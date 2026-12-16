import { Field,inputClass } from "@/components/ui/field";

export type Option={value:string;label:string};
export function Select({name,label,options,value="",required=false}:{name:string;label:string;options:Option[];value?:string;required?:boolean}){
  return <label className="grid gap-1.5 text-sm font-medium">{label}
    <select name={name} defaultValue={value} required={required} className={inputClass}>
      {!options.some(x=>x.value==="")&&<option value="">Select {label.toLowerCase()}</option>}
      {options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>;
}
export function Text({name,label,value="",required=false,area=false,type="text",list,fieldId}:{name:string;fieldId?:string;label:string;value?:string|number|null;required?:boolean;area?:boolean;type?:string;list?:string}){
  return area?<label className="grid gap-1.5 text-sm font-medium">{label}<textarea name={name} defaultValue={value??""} rows={3} required={required} className={inputClass}/></label>
  :<Field key={name} id={fieldId ?? name} label={label} name={name} defaultValue={value??""} required={required} type={type} list={list}/>;
}
export const options=(values:readonly string[])=>values.map(value=>({value,label:value.replaceAll("_"," ").replace(/^./,x=>x.toUpperCase())}));
