"use client";
import { useEffect,useState } from "react";
import type { batchCodes } from "@/lib/course-batch";

type Row = {course_id:string;name:string};
type Batch = NonNullable<ReturnType<typeof batchCodes>>;
export function CourseBatch({batch,term,existing,zh,slot,onAdd,onClear}:{
  batch:Batch;term:string;existing:string[];zh:boolean;slot:string;
  onAdd:(courses:Row[])=>void;onClear:()=>void;
}) {
  const [found,setFound] = useState<Record<string,Row|null|undefined>>({});
  const [retry,setRetry] = useState(0);
  const [skip,setSkip] = useState<string[]>([]);
  const query = batch.tooMany ? "" : batch.codes.filter(code=>!existing.includes(code)).join(",");
  useEffect(()=>{
    if (!query) return;
    const controller = new AbortController();
    const timer = window.setTimeout(()=>{
      void Promise.all(query.split(",").map(async code=>{
        try {
          const r = await fetch("/api/search?term="+term+"&q="+code,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
          if(!r.ok) throw Error();
          const data=await r.json() as {results?:Row[]};
          return [code,data.results?.find(item=>item.course_id===code) ?? null] as const;
        } catch {return [code,undefined] as const;}
      })).then(rows=>{if(!controller.signal.aborted) setFound(Object.fromEntries(rows));});
    },400);
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[term,query,retry]);
  const add = batch.codes.flatMap(c=>!existing.includes(c) && !skip.includes(c) && found[c] ? [found[c]] : []);
  const pending = !!query && query.split(",").some(c=>!(c in found));
  const failed = Object.keys(found).some(c=>found[c]===undefined);
  const left = 10-existing.length;
  return <div className="mt-3 rounded-xl border border-neutral-200 bg-white p-3 text-sm">
    <div className="flex items-center justify-between gap-2"><strong>{zh?"批量加课":"Add courses"} · {slot}</strong>
      <button className="min-h-11 px-2 underline" onClick={onClear}>{zh?"清空输入":"Clear input"}</button>
    </div>
    {!!batch.duplicates && <p>{zh?"已合并重复课号 ":"Duplicates skipped "}{batch.duplicates}</p>}
    {!!batch.invalid.length && <p className="break-all text-amber-900">{zh?"未识别 ":"Unrecognized "}{batch.invalid.join(", ")}</p>}
    {batch.tooMany ? <p role="alert">{zh?"每次最多核对 10 个不同课号。":"Check up to 10 unique codes at a time."}</p> : <>
      {batch.codes.map(code=>{
        const taken=existing.includes(code), item=found[code];
        return <label key={code} className="flex min-h-11 items-center gap-2 border-b border-neutral-100 py-2">
          <input type="checkbox" className="size-5 shrink-0" disabled={taken || !item} checked={!!item && !taken && !skip.includes(code)}
            onChange={e=>setSkip(e.target.checked?skip.filter(c=>c!==code):[...skip,code])}/>
          <span><b>{code}</b> · {taken ? (zh?"已加入":"Already added") : item?.name ?? (item===null ? (zh?"本学期未找到":"Not listed this term") : code in found ? (zh?"查询失败":"Lookup failed") : (zh?"核对中…":"Checking…"))}</span>
        </label>;
      })}
      {failed && <button className="min-h-11 underline" onClick={()=>{setFound({});setRetry(n=>n+1);}}>{zh?"重试查询":"Retry"}</button>}
      <p className="my-2" role="status">{zh?"还可加入 ":"Slots left "}{left}{add.length>left && (zh?" · 请减少勾选":" · Select fewer courses")}</p>
      <button className="min-h-11 w-full rounded-lg bg-[#c4122a] px-3 font-semibold text-white disabled:bg-neutral-400" disabled={pending || !add.length || add.length>left} onClick={()=>onAdd(add)}>{zh?"加入计划 "+slot+" · "+add.length+" 门":"Add "+add.length+" to Plan "+slot}</button>
    </>}
  </div>;
}
