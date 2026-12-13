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

/** Which cards are wide, and which carry colour, so the eye has a place to start. */
const layout = [
  "lg:col-span-2 bg-brand text-white",
  "bg-card text-ink border border-line",
  "bg-card text-ink border border-line",
  "bg-lime text-brand",
  "bg-lime text-brand",
  "bg-card text-ink border border-line",
  "bg-card text-ink border border-line",
  "lg:col-span-2 bg-brand text-white",
] as const;

/** What the product does, in plain words, as a bento grid. */
export function SectionFeatures() {
  return (
    <section id="what-it-does" className="bg-paper-deep py-20 md:py-28">
      <Container>
        <p className="text-sm font-semibold text-accent-ink dark:text-lime">What FoundNearBy does</p>
        <h2 className="poster mt-3 max-w-4xl text-6xl text-ink md:text-8xl">Be the one they choose.</h2>
        <p className="mt-6 max-w-2xl text-base leading-relaxed text-brand-muted md:text-lg">
          Customers ask Google and AI where to go, and your Google Business Profile is often what they see first. FoundNearBy
          does the weekly work that keeps it accurate, active and trusted, and shows you every step.
        </p>

        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((item, index) => (
            <li key={item.title} className={`flex min-h-56 flex-col justify-between gap-8 rounded-[2rem] p-6 md:p-8 ${layout[index]}`}>
              <item.icon className="size-7" aria-hidden />
              <div>
                <h3 className="font-display text-2xl font-semibold tracking-tight">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed opacity-80">{item.copy}</p>
              </div>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
