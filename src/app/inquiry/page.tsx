import { PublicHeader } from "@/components/public-header";
import { PageHeader } from "@/components/page-header";
import { publicInquiry } from "@/modules/admissions/actions";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select, Text } from "@/modules/admissions/fields";
import { listPublishedCourses } from "@/modules/admissions/catalog";
import { Checkbox } from "@/components/ui/checkbox";
export const dynamic = "force-dynamic";
export default async function Inquiry() {
  const courses = await listPublishedCourses();
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="public-main" data-density="compact">
        <div className="public-split">
          <div className="auth-card" data-align="start">
            <PageHeader
              eyebrow="Inquiry"
              title="Ask about an internship"
              description="Fields marked * are required."
            />
            <AdmissionForm
              action={publicInquiry}
              label="Send inquiry"
              className="grid gap-4"
            >
              <input type="hidden" name="source" value="website" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Text name="name" label="Full name" required />
                <Text name="email" label="Email" type="email" required />
                <Text name="phone" label="Phone" type="tel" />
                <Text name="college" label="College or university" />
              </div>
              <Select
                name="courseId"
                label="Program"
                options={[
                  { value: "", label: "Any program" },
                  ...courses.map((x) => ({ value: x.id, label: x.title })),
                ]}
              />
              <Text
                name="message"
                label="What would you like to know?"
                area
                required
              />
              <Checkbox
                name="consent"
                required
                label="I agree that Gradmy may use these details to respond to my inquiry."
              />
            </AdmissionForm>
          </div>
          {/* Kit p1: brand panel shows on the left from 900px; on phones the form comes first. */}
          <aside className="split-panel" aria-label="What happens next">
            <span className="gradmy-hero-pill">Admissions</span>
            <p className="split-panel-title">Let’s find your program.</p>
            <ul className="split-panel-list">
              <li>
                <span aria-hidden="true">01</span>
                <span>Tell us about yourself and what you want to learn.</span>
              </li>
              <li>
                <span aria-hidden="true">02</span>
                <span>Our admissions team replies to you by email.</span>
              </li>
              <li>
                <span aria-hidden="true">03</span>
                <span>
                  Get the right track, batch dates and a link to apply.
                </span>
              </li>
            </ul>
            <div className="split-panel-foot">
              <div>
                <strong>{courses.length || "New"}</strong>
                {courses.length === 1 ? "Open program" : "Open programs"}
              </div>
              <div>
                <strong>Email</strong>Reply to your inbox
              </div>
              <div>
                <strong>Private</strong>Used only to reply
              </div>
            </div>
          </aside>
        </div>
      </main>
    </>
  );
}
