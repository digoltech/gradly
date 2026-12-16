"use client";

import { useCallback,useEffect,useRef,useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import type { ExamAnswer } from "@/db/schema/evaluation";
import type { internQuestions } from "./service";
import { saveExamAction } from "./actions";

type Question=Awaited<ReturnType<typeof internQuestions>>[number];
export function AttemptForm({attemptId,initialVersion,initialAnswers,questions,files,remainingSeconds}:{
  attemptId:string;initialVersion:number;initialAnswers:Record<string,ExamAnswer>;questions:Question[];
  files:{id:string;name:string}[];remainingSeconds:number;
}){
  const router=useRouter();
  const [answers,setAnswers]=useState(initialAnswers);
  const [seconds,setSeconds]=useState(remainingSeconds);
  const [saved,setSaved]=useState("All answers saved.");
  const [busy,setBusy]=useState(false);
  const [closed,setClosed]=useState(false);
  const version=useRef(initialVersion);
  const lastSaved=useRef(initialAnswers);
  const inFlight=useRef(false);
  const expiryChecked=useRef(false);
  const lastAuto=useRef(initialAnswers);
  const timedOut=seconds===0;
  const [confirm,setConfirm]=useState(false);

  const save=useCallback(async (value:Record<string,ExamAnswer>,submit:boolean)=>{
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setSaved(submit?"Submitting…":"Saving answers…");
    try{
      const result=await saveExamAction({attemptId,answerVersion:version.current,answers:value,submit});
      if(!result.success){setSaved(result.message);return;}
      version.current=result.answerVersion;
      lastSaved.current=value;
      if(result.state!=="in_progress"){
        setClosed(true);
        setSaved(result.state==="expired"?"Time expired. Your saved answers were recorded.":"Assessment submitted.");
        router.refresh();
      }else setSaved("All answers saved.");
    }catch{setSaved("Answers could not be saved. Use Save answers to retry.");}
    finally{inFlight.current=false;setBusy(false);}
  },[attemptId,router]);

  useEffect(()=>{
    const end=performance.now()+remainingSeconds*1000;
    const timer=window.setInterval(()=>setSeconds(Math.max(0,Math.ceil((end-performance.now())/1000))),500);
    return ()=>window.clearInterval(timer);
  },[remainingSeconds]);

  useEffect(()=>{
    if(!closed&&timedOut&&!busy&&!expiryChecked.current){
      const timer=window.setTimeout(()=>{
        expiryChecked.current=true;
        void save(answers,false);
      },200);
      return ()=>window.clearTimeout(timer);
    }
  },[answers,busy,closed,save,timedOut]);

  useEffect(()=>{
    if(closed||busy||answers===lastSaved.current||answers===lastAuto.current||timedOut)return;
    const timer=window.setTimeout(()=>{
      lastAuto.current=answers;
      void save(answers,false);
    },1000);
    return ()=>window.clearTimeout(timer);
  },[answers,busy,closed,save,timedOut]);

  const update=(id:string,value:Partial<ExamAnswer>)=>{
    setAnswers(previous=>({...previous,[id]:{...previous[id],value:previous[id]?.value??"",...value}}));
    setSaved("Changes waiting to save.");
  };
  const time=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
  return <div className="grid min-w-0 gap-4">
    <div className="surface flex flex-wrap items-center justify-between gap-3 p-4">
      <p>Time remaining <strong className="tabular-nums">{time}</strong></p><p role="status">{saved}</p>
    </div>
    <fieldset className="grid min-w-0 gap-4" disabled={closed||seconds===0}>
      {questions.map((question,index)=>{
        const answer=answers[question.id];
        return <section className="surface grid min-w-0 gap-3 p-5" key={question.id}>
          <h2 className="font-semibold">Question {index+1} · {question.maxMarks} marks</h2>
          <p className="whitespace-pre-wrap break-words">{question.prompt}</p>
          {question.kind==="mcq"?<div className="grid gap-2">{question.choices.map((choice,position)=><label className="flex items-start gap-2" key={position}>
            <input className="mt-1" type="radio" name={question.id} checked={answer?.value===String(position)} onChange={()=>update(question.id,{value:String(position)})}/>
            <span>{choice}</span>
          </label>)}</div>:<>
            <label className="grid gap-2 text-sm font-medium">Answer {index+1}{question.kind==="coding"||question.kind==="practical"?" (text, code or link)":""}
              <textarea className={inputClass} rows={5} maxLength={12000} value={answer?.value??""} onChange={event=>update(question.id,{value:event.target.value})}/>
            </label>
            {(question.kind==="coding"||question.kind==="practical")&&files.length>0&&<label className="grid gap-2 text-sm font-medium">File for answer {index+1}
              <select className={inputClass} value={answer?.fileId??""} onChange={event=>update(question.id,{fileId:event.target.value||undefined})}>
                <option value="">No file</option>{files.map(file=><option value={file.id} key={file.id}>{file.name}</option>)}
              </select>
            </label>}
          </>}
        </section>;
      })}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" type="button" disabled={busy} onClick={()=>void save(answers,false)}>Save answers</Button>
        {!confirm?<Button type="button" onClick={()=>setConfirm(true)}>Submit assessment</Button>:
          <><Button type="button" disabled={busy} onClick={()=>void save(answers,true)}>Confirm submission</Button>
            <Button type="button" variant="outline" onClick={()=>setConfirm(false)}>Keep editing</Button></>}
      </div>
    </fieldset>
    {seconds===0&&!closed&&<Button variant="outline" type="button" disabled={busy} onClick={()=>void save(answers,false)}>Refresh attempt status</Button>}
  </div>;
}
