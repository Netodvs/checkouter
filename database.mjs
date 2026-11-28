import { DatabaseSync } from 'node:sqlite';
import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';

// The checkout services use SQLite's synchronous statement interface locally.
// On hosted instances a worker owns the PostgreSQL connection and transactions.
export function openDatabase(filename, connectionString) {
  if (!connectionString) return new DatabaseSync(filename);
  const channel=new MessageChannel();
  const worker=new Worker(new URL('./postgres-worker.mjs',import.meta.url),{
    workerData:{port:channel.port2,connectionString},transferList:[channel.port2]
  });
  worker.unref();
  channel.port1.unref();
  let failure;
  function call(mode,sql,args=[]) {
    if(failure)throw failure;
    const signal=new Int32Array(new SharedArrayBuffer(4));
    channel.port1.postMessage({mode,sql,args,signal});
    if(Atomics.wait(signal,0,0,12000)==='timed-out') {
      void worker.terminate();
      failure=new Error('O banco de dados não respondeu a tempo.');
      throw failure;
    }
    const reply=receiveMessageOnPort(channel.port1)?.message;
    if(!reply?.ok)throw new Error(reply?.error || 'Resposta do banco indisponível.');
    return reply.value;
  }
  return {
    exec:sql=>call('exec',sql),
    prepare:sql=>({all:(...args)=>call('all',sql,args),get:(...args)=>call('get',sql,args),run:(...args)=>call('run',sql,args)})
  };
}

export function persistentMap(db, namespace, lifespan) {
  db.exec('CREATE TABLE IF NOT EXISTS runtime_state (namespace TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(namespace,id))');
  const get=db.prepare('SELECT value FROM runtime_state WHERE namespace=? AND id=? AND expires>?');
  const set=db.prepare('INSERT INTO runtime_state VALUES (?,?,?,?) ON CONFLICT(namespace,id) DO UPDATE SET value=excluded.value,expires=excluded.expires');
  const remove=db.prepare('DELETE FROM runtime_state WHERE namespace=? AND id=?');
  const expire=db.prepare('DELETE FROM runtime_state WHERE namespace=? AND expires<=?');
  return {
    get:id=>{const row=id && get.get(namespace,id,Date.now());return row ? JSON.parse(row.value) : undefined;},
    set:(id,value)=>{if(Math.random()<0.05)expire.run(namespace,Date.now());set.run(namespace,id,JSON.stringify(value),Date.now()+lifespan);},
    delete:id=>{if(id)remove.run(namespace,id);}
  };
}
