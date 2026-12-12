import {
  BotIcon,
  Building2Icon,
  CalendarDaysIcon,
  ChartNoAxesColumnIncreasingIcon,
  CheckCheckIcon,
  FileBarChartIcon,
  FileTextIcon,
  GaugeIcon,
  GlobeIcon,
  HistoryIcon,
  ImageIcon,
  InboxIcon,
  KeyRoundIcon,
  LightbulbIcon,
  Link2Icon,
  ListChecksIcon,
  MapPinnedIcon,
  MegaphoneIcon,
  MessageSquareReplyIcon,
  RadarIcon,
  ScanSearchIcon,
  StarIcon,
  StoreIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import type { ToolFeatureIcon } from "@/components/app/tools-catalog";
import type {
  UtilityToolGroup,
  UtilityToolIcon,
} from "@/components/app/utility-tools-catalog";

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

/** Icons for the Tools utility shelf (tray, sidebar, hub). */
export const UTILITY_ICONS: Record<UtilityToolIcon, LucideIcon> = {
  visibility: ChartNoAxesColumnIncreasingIcon,
  nap: MapPinnedIcon,
  website: GlobeIcon,
  directories: StoreIcon,
  competitors: UsersIcon,
  keywords: KeyRoundIcon,
};

/** Category icons for the Tools tray strip. */
export const UTILITY_GROUP_ICONS: Record<UtilityToolGroup, LucideIcon> = {
  check: ScanSearchIcon,
  ideas: LightbulbIcon,
};
