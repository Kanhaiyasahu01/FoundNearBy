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
    <section id="what-it-does" className="border-b border-line bg-brand py-20 text-white md:py-24">
      <Container>
        <p className="text-sm font-medium tracking-[0.18em] text-lime/80 uppercase">
          What FoundNearBy does
        </p>
        <h2 className="mt-3 max-w-3xl font-display text-4xl leading-[1.05] font-semibold tracking-tight md:text-5xl">
          The weekly work on your Google profile, done for you.
        </h2>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-white/70 md:text-lg">
          A Google Business Profile that is complete, active and well looked after is what
          customers see first when they search for what you do. FoundNearBy does that work and
          shows you every step.
        </p>

        <ul className="mt-14 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((item) => (
            <li key={item.title} className="flex flex-col gap-3 border-t border-white/15 pt-6">
              <item.icon className="size-5 text-lime" aria-hidden />
              <h3 className="font-display text-xl font-semibold tracking-tight">{item.title}</h3>
              <p className="text-sm leading-relaxed text-white/70">{item.copy}</p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
