# 0034. Four tabs: Reviews moves into Tools, Home becomes "what needs you today"

Status: Accepted (product owner, 2026-11-20: move the agent, listing, grow and workspace groups
off Home into Tools, put the growth tools first, and drop the Reviews tab; chose "4 tabs, Tools
third"). Supersedes the tab set in [0014](./0014-tools-tray-nav.md) and
[0021](./0021-tools-utility-shelf.md).
Date: 2026-11-20

## Context

Home carried a launcher grid with every tool (agent work, listing, grow, workspace) between the
score and the insights, so the first screen mixed "what needs me" with "everything I can do". The
Tools tab held only checks (the visibility audit and Soon items), and Reviews had its own tab even
though it is one growth tool among several.

## Decision

1. Owner tabs on a phone: **Home · Automation · Tools · Account** (4). Reviews is no longer a
   tab; its page (`/reviews`) stays and is the first tile under Tools. The tab bar can hold four
   evenly; "Tools exactly in the centre" would need three tabs or five, and the owner chose four.
2. **Home** is what needs the owner today: the Local Visibility Score and four small scores,
   Needs you (approvals), Today (the top task), the real Google numbers, the agent's recent
   activity, profile health and the free audit. No tool launcher.
3. **Tools** (`/tools`) is everything run on demand, in this order: **Grow your business** first
   (Reviews, Posts, Photos, Ask for reviews, Content calendar, Enquiries) as cards with the
   count waiting for the owner; then Agent work (Actions, Pilot), Analytics (Reports, Changes on
   Google) and Your workspace (profile, businesses, templates, Connect Google) as compact tiles;
   then the checks and ideas shelf (audit, Soon items).
4. The Tools tab lights for `/tools/*`, `/reviews` and `/audit/*`. Its badge is the number of
   items waiting for the owner's OK (it was on Reviews). The Reviews and Actions tiles carry their
   own counts.
5. Capability-gated tools still never appear as dead tiles.

## Consequences

- The Home launcher component and its test were removed; the catalog (`tools-catalog.ts`) now
  feeds only the Tools hub.
- One more tap to reach Reviews from the tab bar; the Today card and the Tools badge surface
  waiting replies, so the common case (reply to a new review) is still one tap from Home.
- Anything that linked to "Home" as the launcher was checked: none found in tool pages.
