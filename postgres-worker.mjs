import {workerData} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {rootCertificates} from 'node:tls';
import pg from 'pg';

const {port,connectionString}=workerData;
pg.types.setTypeParser(20,value=>Number(value));
const databaseUrl=new URL(connectionString);
const supabase=databaseUrl.hostname.endsWith('.supabase.com') || databaseUrl.hostname.endsWith('.supabase.co');
if(supabase)for(const name of ['sslmode','sslcert','sslkey','sslrootcert'])databaseUrl.searchParams.delete(name);
const ssl=supabase ? {rejectUnauthorized:true,ca:[...rootCertificates,readFileSync(new URL('./supabase-ca.pem',import.meta.url),'utf8')]} : undefined;
const pool=new pg.Pool({connectionString:databaseUrl.href,ssl,max:1,connectionTimeoutMillis:5000});
pool.on('error',()=>{});
let transaction;
const configured=new WeakSet();

async function acquire(){
  const client=await pool.connect();
  if(configured.has(client))return client;
  try{
    await client.query('CREATE SCHEMA IF NOT EXISTS checkouter');
    await client.query('SET search_path TO checkouter; SET statement_timeout TO 7000');
    configured.add(client);
    return client;
  }catch(error){client.release(error);throw error;}
}

function postgresSql(source) {
  let index=0;
  const ignore=/^\s*INSERT OR IGNORE INTO /i.test(source);
  const sql=source.replace(/^\s*INSERT OR IGNORE INTO /i,'INSERT INTO ')
    .replace(/\be\.rowid\b/g,'e.id').replace(/\b(created|expires|amount)\s+INT(?:EGER)?\b/gi,'$1 BIGINT')
    .replace(/\?/g,()=>'$'+(++index));
  return ignore?sql+' ON CONFLICT DO NOTHING':sql;
}

async function query(mode,sql,args) {
  if(mode==='exec')sql=sql.replace(/PRAGMA journal_mode = WAL;/gi,'').trim();
  if(!sql)return;
  if(mode==='exec' && sql==='BEGIN'){
    transaction=await acquire();
    try {
      await transaction.query('BEGIN');
      await transaction.query('SELECT pg_advisory_xact_lock(328150204)');
    }
    catch(error){transaction.release(error);transaction=null;throw error;}
    return;
  }
  if(mode==='exec' && (sql==='COMMIT' || sql==='ROLLBACK')){
    if(!transaction)return;
    const client=transaction;
    transaction=null;
    try{await client.query(sql);}finally{client.release();}
    return;
  }
  const client=transaction || await acquire();
  let result;
  try{result=await client.query(postgresSql(sql),args);}
  finally{if(!transaction)client.release();}
  if(mode==='all')return result.rows;
  if(mode==='get')return result.rows[0];
  if(mode==='run')return {changes:result.rowCount};
}

port.on('message',async ({mode,sql,args,signal})=>{
  try{port.postMessage({ok:true,value:await query(mode,sql,args)});}
  catch(error){port.postMessage({ok:false,error:error.message});}
  finally{Atomics.store(signal,0,1);Atomics.notify(signal,0);}
});
