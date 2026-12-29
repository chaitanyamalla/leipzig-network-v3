// Build only the public map. The timetable is updated separately on GitHub.
import {cp, mkdir, readFile, writeFile, readdir, stat} from "node:fs/promises";
import {join} from "node:path";
const out="build/pages";
await mkdir("build",{recursive:true});
await mkdir(out); // refuse to publish stale files from an earlier build
await cp("public",out,{recursive:true});
const extras=join(out,"extras.js");
const js=await readFile(extras,"utf8");
if(!js.includes("const staticMap = false;"))throw Error("Check static site configuration");
await writeFile(extras,js.replace("const staticMap = false;","const staticMap = true;"));
await writeFile(join(out,"_headers"),`/lib/*
  Cache-Control: public, max-age=31536000, immutable
/admin*
  X-Robots-Tag: noindex
`);
await writeFile(join(out,"404.html"),'<!doctype html><meta charset="utf-8"><title>Leipzig Netz</title><a href="/">Leipzig Netz 3D</a>');
const paths=await readdir(out,{recursive:true});
let count=0,max=0;
for(const path of paths){
  const file=await stat(join(out,path));
  if(!file.isFile())continue;
  if(file.size>25*1024*1024)throw Error(path+" exceeds Pages file limit");
  count++;max=Math.max(max,file.size);
}
if(count>20000)throw Error("Too many files for Pages Free");
console.log({count,max});
