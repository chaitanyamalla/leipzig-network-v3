import assert from "node:assert/strict";
import worker from "../feedback/worker.mjs";
const origin="https://leipzig3d.de";
let message;
const env={MAIL:{send:async m=>{message=m;return {messageId:"mock"}}},LIMIT:{limit:async()=>({success:true})}};
async function submit(data,o=origin){
 const body=JSON.stringify({text:"Feedback test",mail:"",info:"map",...data});
 return worker.fetch(new Request(origin+"/api/feedback",{method:"POST",body,headers:{origin:o,"Content-Type":"application/json","Content-Length":String(body.length)}}),env);
}
assert.equal((await submit({},"https://other.invalid")).status,403);
for(const data of [{site:"spam"},{text:" "},{text:"x".repeat(2001)},{mail:"a@b.de\nBcc: other@example.org"}])assert.equal((await submit(data)).status,400);
assert.equal(message,undefined);
assert.equal((await submit({mail:"tester@example.org",to:"fake@example.org"})).status,200);
assert.equal(message.to,"malla_007@outlook.de");
assert.equal(message.replyTo,"tester@example.org");
env.MAIL.send=async()=>{throw Error()};
assert.equal((await submit({})).status,502);
env.LIMIT.limit=async()=>({success:false});
assert.equal((await submit({})).status,429);
