import {
  BellRingIcon,
  CameraIcon,
  ClipboardListIcon,
  MessageSquareReplyIcon,
  NewspaperIcon,
  SparklesIcon,
  StarIcon,
  TrendingUpIcon,
} from "lucide-react";
import { Container } from "@/components/layout/container";

/** What FoundNearBy does for a Google Business Profile, one line of outcome and one of how. Everything here is built. */
const features = [
  {
    icon: MessageSquareReplyIcon,
    title: "Replies to your reviews",
    copy: "Drafts a reply to every new review in your voice and in the customer's language. Replies to 4 and 5 star reviews can go out on their own if you allow it. The rest wait for you.",
  },
  {
    icon: NewspaperIcon,
    title: "Posts every week",
    copy: "Writes Google posts with a photo and schedules them for you. Offers and events included. You approve each post.",
  },
  {
    icon: CameraIcon,
    title: "Adds photos steadily",
    copy: "Add photos from your phone once. FoundNearBy puts them on Google a few at a time, with the right category, so your profile never goes stale.",
  },
  {
    icon: SparklesIcon,
    title: "Keeps your profile complete",
    copy: "Every week it checks your description, attributes and services and prepares the fixes for your OK, so Google and customers see a complete business.",
  },
  {
    icon: StarIcon,
    title: "Gets you more reviews",
    copy: "A ready WhatsApp or SMS message, a QR code and a link that opens your Google review page. Ask in two taps.",
  },
  {
    icon: BellRingIcon,
    title: "Guards your Google profile",
    copy: "Alerts you when someone changes your Google profile, and lets you keep the change or put it back.",
  },
  {
    icon: ClipboardListIcon,
    title: "Shows what to fix",
    copy: "A Local Visibility Score out of 100 and a weekly plan: reply, ask for a review, add a photo, post an update.",
  },
  {
    icon: TrendingUpIcon,
    title: "Shows what customers did",
    copy: "Calls, direction requests and website clicks from your profile, compared with the previous period.",
  },
] as const;

/** What the product does, in plain words, straight after the hero. */
export function SectionFeatures() {
  return (
    <section id="what-it-does" className="bg-paper-deep py-20 md:py-28">
      <Container>
        <div className="reveal max-w-3xl">
          <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">What FoundNearBy does</p>
          <h2 className="poster mt-3 text-5xl text-ink md:text-7xl">
            The weekly work, <span className="text-gradient">done for you.</span>
          </h2>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-brand-muted md:text-lg">
            A Google Business Profile that is complete, active and well looked after is what customers see first when they search
            for what you do. FoundNearBy does that work and shows you every step.
          </p>
        </div>

        {/* A bento grid: the first and last cards are wide, so the eye has somewhere to start and stop. */}
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((item, index) => {
            const wide = index === 0 || index === features.length - 1;
            return (
              <li
                key={item.title}
                className={`reveal flex flex-col gap-3 rounded-[1.75rem] border p-6 transition-shadow hover:shadow-[0_24px_60px_-30px_rgba(41,112,246,0.6)] md:p-7 ${
                  wide ? "border-transparent bg-gradient-to-br from-[#1d4ed8] via-[#2970f6] to-[#6ea8ff] text-white lg:col-span-2" : "border-line bg-card text-ink"
                }`}
              >
                <span className={`grid size-12 place-items-center rounded-2xl ${wide ? "bg-white text-[#1b55cc]" : "bg-lime text-accent-ink"}`}>
                  <item.icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-2 text-xl font-semibold tracking-tight">{item.title}</h3>
                <p className={`text-sm leading-relaxed ${wide ? "text-white/85" : "text-brand-muted"}`}>{item.copy}</p>
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}
