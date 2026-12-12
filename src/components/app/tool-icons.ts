import {
  BotIcon,
  Building2Icon,
  CalendarDaysIcon,
  CheckCheckIcon,
  FileBarChartIcon,
  FileTextIcon,
  GaugeIcon,
  GlobeIcon,
  HistoryIcon,
  ImageIcon,
  InboxIcon,
  Link2Icon,
  ListChecksIcon,
  MegaphoneIcon,
  MessageSquareReplyIcon,
  RadarIcon,
  StarIcon,
  StoreIcon,
  type LucideIcon,
} from "lucide-react";
import type { ToolFeatureIcon } from "@/components/app/tools-catalog";

/**
 * One icon per Home product feature so a feature looks the same on the
 * quick-access grid wherever it appears.
 */
export const FEATURE_ICONS: Record<ToolFeatureIcon, LucideIcon> = {
  reviews: MessageSquareReplyIcon,
  score: GaugeIcon,
  changes: HistoryIcon,
  posts: MegaphoneIcon,
  calendar: CalendarDaysIcon,
  reports: FileBarChartIcon,
  media: ImageIcon,
  actions: ListChecksIcon,
  ready: CheckCheckIcon,
  pilot: BotIcon,
  reviewsAsk: StarIcon,
  enquiries: InboxIcon,
  connect: Link2Icon,
  business: StoreIcon,
  templates: FileTextIcon,
  businesses: Building2Icon,
  websiteBuilder: GlobeIcon,
  mapsRanking: RadarIcon,
};
