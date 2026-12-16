"use client";
import { startTransition,useActionState,useEffect,useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { Result } from "./actions";

export function AdmissionForm({action,children,label="Save",id,bare=false,variant,className}:{id?:string;action:(old:Result|null,data:FormData)=>Promise<Result>;children:React.ReactNode;label?:string;
  /** Render without the card surface, e.g. inside a signature card. */bare?:boolean;variant?:"primary"|"outline"|"carbon"|"lime"|"secondary"|"danger";className?:string}){
  const router=useRouter();
  const [state,send,pending]=useActionState(action,null);
  useEffect(()=>{
    if(state?.success&&state.next){router.push(state.next);router.refresh();}
  },[router,state]);
  return <form id={id} className={className??(bare?"grid gap-3":"section-card")} onSubmit={event=>{
    event.preventDefault();
    const submitter=(event.nativeEvent as SubmitEvent).submitter;
    const data=new FormData(event.currentTarget,submitter);
    startTransition(()=>send(data));
  }}>
    <fieldset disabled={pending} className="grid min-w-0 gap-4">{children}
      <div><Button type="submit" variant={variant} className={bare?"w-full sm:w-auto":undefined} aria-busy={pending}>{pending?"Saving…":label}</Button></div>
    </fieldset>
    {state&&<p role={state.success?"status":"alert"} className={`whitespace-pre-wrap break-words text-sm font-medium ${bare?"":state.success?"text-success":"text-destructive"}`}>{state.message}</p>}
  </form>;
}

async function resumeRequest(data:unknown){
  const result=await fetch("/api/admissions/resume",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  const response=await result.json();
  if(!result.ok)throw new Error(response.error||"The document request failed.");
  return response as {id?:string;url?:string;status?:string};
}
export function ResumeControls({applicationId,pendingId}:{applicationId:string;pendingId?:string}){
  const router=useRouter();
  const [file,setFile]=useState<File>();
  const [last,setLast]=useState(pendingId);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  async function run(upload:boolean){
    setBusy(true);
    setMessage(upload?"Uploading resume…":"Scanning resume…");
    try{
      let documentId=last;
      if(upload&&file){
        const intent=await resumeRequest({operation:"upload",applicationId,name:file.name,bytes:file.size});
        if(!intent.url||!intent.id)throw new Error("Upload could not start.");
        const sent=await fetch(intent.url,{method:"PUT",headers:{"Content-Type":"application/pdf"},body:file});
        if(!sent.ok)throw new Error("The upload did not finish. Try uploading again.");
        documentId=intent.id;setLast(documentId);
      }
      if(!documentId)throw new Error("Choose a resume first.");
      setMessage("Scanning resume…");
      const result=await resumeRequest({operation:"scan",documentId});
      setMessage(result.status==="clean"?"Resume passed scanning.":"Choose a different resume. This file did not pass screening.");
      router.refresh();
    }catch(error){setMessage(error instanceof Error?error.message:"Upload failed.");}
    finally{setBusy(false);}
  }
  return <section className="surface grid gap-3 p-5 sm:p-7">
    <h2 className="text-xl font-semibold">Resume</h2>
    <label htmlFor="resume" className="text-sm">PDF, up to 10 MB</label>
    <input id="resume" className="w-full min-w-0 max-w-full" type="file" accept="application/pdf,.pdf" onChange={e=>setFile(e.target.files?.[0])}/>
    <div className="flex flex-wrap gap-2"><Button onClick={()=>void run(true)} disabled={!file||busy}>Upload and scan</Button>
    {last&&<Button variant="outline" onClick={()=>void run(false)} disabled={busy}>Retry scan</Button>}</div>
    {message&&<p role="status" className="text-sm">{message}</p>}
  </section>;
}
export function ResumeDownload({id}:{id:string}){
  const [error,setError]=useState("");
  return <div><Button variant="outline" onClick={async()=>{
    try{const result=await resumeRequest({operation:"download",documentId:id});if(result.url)window.location.assign(result.url);}
    catch{setError("Download is unavailable.");}
  }}>Download resume</Button>{error&&<p role="alert">{error}</p>}</div>;
}
