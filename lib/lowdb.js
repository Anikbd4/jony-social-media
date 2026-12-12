const fs = require('fs');
const path = require('path');
let db;
let writeQueue = Promise.resolve();
const collections = ['User','Post','Message','Notification','OTP','Report','Story'];
async function init(){
  if(db) return db;
  const { Low } = await import('lowdb');
  const { JSONFile } = await import('lowdb/node');
  const file = path.join(__dirname,'..','data','db.json');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  db = new Low(new JSONFile(file), Object.fromEntries(collections.map(k=>[k,[]])));
  await db.read();
  if(!db.data) db.data = Object.fromEntries(collections.map(k=>[k,[]]));
  for(const k of collections) if(!Array.isArray(db.data[k])) db.data[k]=[];
  await db.write();
  return db;
}
async function read(){const d=await init(); await d.read(); return d;}
async function write(){const d=await init(); writeQueue=writeQueue.then(()=>d.write()); return writeQueue;}
module.exports={init,read,write};
