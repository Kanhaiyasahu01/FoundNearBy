import { POST_TOPIC_LABEL, type PostTopic } from "@/server/posts/topic";

/** Small pill marking an event or offer post (plain updates get no badge). */
export function TopicBadge({ topic }: { topic: Exclude<PostTopic, "STANDARD"> }) {
  return (
    <span className="rounded-full bg-lime/60 px-2.5 py-1 text-xs font-semibold text-accent-ink">
      {POST_TOPIC_LABEL[topic]}
    </span>
  );
}
