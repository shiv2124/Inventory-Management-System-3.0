import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8185' || process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9199' || process.env.GCLOUD_PROJECT !== 'demo-ui-review') throw Error('Emulators required');
const project = 'demo-ui-review';
const {privateKey} = generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
process.env.FIREBASE_SERVICE_ACCOUNT_JSON=JSON.stringify({project_id:project,client_email:'test@demo-ui-review.iam.gserviceaccount.com',private_key:privateKey});
process.env.VITE_FIREBASE_PROJECT_ID=project;
const app=initializeApp({projectId:project},'test-seed'), auth=getAuth(app), db=getFirestore(app);
const handler=(await import('../api/delete-staff.js')).default;
await auth.createUser({uid:'reviewactor',email:'actor@example.com',password:'Review123!'});
await auth.createUser({uid:'reviewtarget',email:'target@example.com',password:'Review123!'});
const batch=db.batch();
for(const [path,data] of Object.entries({
 'stores/review':{status:'ACTIVE'},
 'stores/review/roles/role_admin':{permissions:[]},
 'stores/review/role_usage/cashier':{count:1},
 'users/reviewactor':{storeId:'review',roleId:'role_admin',isActive:true},
 'store_memberships/reviewactor':{storeId:'review',roleId:'role_admin',isActive:true},
 'users/reviewtarget':{storeId:'review',roleId:'cashier',isActive:true},
 'store_memberships/reviewtarget':{storeId:'review',roleId:'cashier',isActive:true}
}))batch.set(db.doc(path),data);
await batch.commit();
const login=await fetch('http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'actor@example.com',password:'Review123!',returnSecureToken:true})});
const token=(await login.json()).idToken; assert.ok(token);
async function call(userId){let status,body; const res={setHeader(){},status(n){status=n;return this},json(v){body=v;return this}}; await handler({method:'POST',headers:{authorization:'Bearer '+token},body:{userId}},res);return {status,body};}
assert.equal((await call('reviewactor')).status,403);
assert.equal((await call('reviewtarget')).status,200);
await assert.rejects(auth.getUser('reviewtarget'),{code:'auth/user-not-found'});
assert.equal((await db.doc('users/reviewtarget').get()).exists,false);
assert.equal((await db.doc('store_memberships/reviewtarget').get()).exists,false);
assert.equal((await db.doc('stores/review/role_usage/cashier').get()).data().count,0);
console.log('PASS emulator API: self-protection, Auth deletion, profile/membership removal and role usage');

