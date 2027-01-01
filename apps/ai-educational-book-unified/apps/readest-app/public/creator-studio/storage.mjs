const NAME='aieb-creator-planner-v1';
let connection;
function db(){
  if(!connection) connection=new Promise((resolve,reject)=>{
    const r=indexedDB.open(NAME,1);
    r.onupgradeneeded=()=>{for(const name of ['projects','assets','versions','bookNotes']) r.result.createObjectStore(name,{keyPath:'id'});};
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
  return connection;
}
async function op(store,mode,fn){
  const d=await db();
  return new Promise((resolve,reject)=>{
    const tx=d.transaction(store,mode);const request=fn(tx.objectStore(store));let value;
    request.onsuccess=()=>{value=request.result;};
    tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('저장 취소'));
  });
}
export const get=(s,id)=>op(s,'readonly',t=>t.get(id));
export const all=s=>op(s,'readonly',t=>t.getAll());
export const put=(s,v)=>op(s,'readwrite',t=>t.put(v));
export const remove=(s,id)=>op(s,'readwrite',t=>t.delete(id));
