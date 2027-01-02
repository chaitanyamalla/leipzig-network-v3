const origins=new Set(["https://leipzig3d.de","https://www.leipzig3d.de","https://leipzig-v3.pages.dev"]);
export default {
  async fetch(request,env){
    const origin=request.headers.get("Origin");
    const headers={"Cache-Control":"no-store","Vary":"Origin"};
    const respond=status=>Response.json({ok:status===200},{status,headers});
    if(!origins.has(origin))return respond(403);
    headers["Access-Control-Allow-Origin"]=origin;
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{...headers,
      "Access-Control-Allow-Methods":"POST","Access-Control-Allow-Headers":"Content-Type"}});
    if(request.method!=="POST")return respond(405);
    if(request.headers.get("Content-Type")?.split(";")[0]!=="application/json")return respond(415);
    if(Number(request.headers.get("Content-Length")??Infinity)>16384)return respond(413);
    const b=await request.json().catch(()=>null);
    if(!b||b.site||typeof b.text!=="string"||typeof b.mail!=="string"||typeof b.info!=="string")return respond(400);
    const text=b.text.trim(),mail=b.mail.trim();
    if(text.length<3||text.length>2000||b.info.length>300||
      (mail&&!/^[^\s@<>,;"]{1,64}@[^\s@<>,;"]{1,120}\.[a-z]{2,24}$/i.test(mail)))return respond(400);
    if(!(await env.LIMIT.limit({key:request.headers.get("CF-Connecting-IP")||"unknown"})).success)return respond(429);
    try{
      const sent=await env.MAIL.send({from:"map@feedback.leipzig3d.de",to:"malla_007@outlook.de",
        subject:"Leipzig3D · Feedback",text:text+"\n\n---\n"+b.info+(mail?"\n"+mail:""),
        ...(mail?{replyTo:mail}:{})});
      return respond(sent.messageId?200:502);
    }catch{return respond(502)}
  }
};
