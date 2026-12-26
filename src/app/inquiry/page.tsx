import { PublicHeader } from "@/components/public-header";
import { PageHeader } from "@/components/page-header";
import { publicInquiry } from "@/modules/admissions/actions";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select,Text } from "@/modules/admissions/fields";
import { listPublishedCourses } from "@/modules/admissions/catalog";
import { Checkbox } from "@/components/ui/checkbox";
export const dynamic="force-dynamic";
export default async function Inquiry(){
  const courses=await listPublishedCourses();
  return <><PublicHeader/><main id="main-content" className="mx-auto grid max-w-3xl gap-5 px-4 py-10">
    <PageHeader title="Ask about an internship"/>
    <AdmissionForm action={publicInquiry} label="Send inquiry">
      <input type="hidden" name="source" value="website"/>
      <Text name="name" label="Full name" required/><Text name="email" label="Email" type="email" required/>
      <Text name="phone" label="Phone" type="tel"/><Text name="college" label="College or university"/>
      <Select name="courseId" label="Program" options={[{value:"",label:"Any program"},...courses.map(x=>({value:x.id,label:x.title}))]}/>
      <Text name="message" label="What would you like to know?" area required/>
      <Checkbox name="consent" required label="I agree that Gradmy may use these details to respond to my inquiry."/>
    </AdmissionForm>
  </main></>;
}
