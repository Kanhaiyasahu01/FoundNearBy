import { MapPinIcon, RouteIcon, StoreIcon } from "lucide-react";
import type { BusinessType } from "@/generated/prisma/enums";

const OPTIONS: readonly {
  value: BusinessType;
  title: string;
  description: string;
  icon: typeof StoreIcon;
}[] = [
  {
    value: "STOREFRONT",
    title: "Customers visit me",
    description: "Shop, clinic, salon, restaurant",
    icon: StoreIcon,
  },
  {
    value: "SERVICE_AREA",
    title: "I go to customers",
    description: "Plumber, electrician, home services",
    icon: RouteIcon,
  },
  {
    value: "HYBRID",
    title: "Both",
    description: "A place to visit and home visits",
    icon: MapPinIcon,
  },
];

type TypeCardsProps = {
  defaultValue?: BusinessType;
};

/**
 * Radio cards with no client JS: the hidden radio is the `peer`, and the card
 * restyles via `peer-checked`. Keep the input BEFORE the card in the DOM.
 */
export function TypeCards({ defaultValue }: TypeCardsProps) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-3">
      <legend className="sr-only">How do customers reach you?</legend>
      {OPTIONS.map((option, index) => {
        const Icon = option.icon;
        return (
          <label key={option.value} className="cursor-pointer">
            <input
              type="radio"
              name="type"
              value={option.value}
              defaultChecked={defaultValue === option.value}
              required={index === 0}
              className="peer sr-only"
            />
            <span className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-card p-4 transition peer-checked:border-ink peer-checked:bg-lime/40 peer-focus-visible:ring-2 peer-focus-visible:ring-ink/40">
              <Icon className="size-5 text-ink" />
              <span className="text-sm font-semibold text-ink">
                {option.title}
              </span>
              <span className="text-xs text-brand-muted">
                {option.description}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
