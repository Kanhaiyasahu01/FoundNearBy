"use client";

import { useState, type ReactNode } from "react";
import { Field, inputClass } from "@/components/forms/field";
import { ServiceInput } from "@/components/business/service-input";

type CategoryEntry = {
  label: string;
  services: readonly string[];
};

type CategoryServicesFieldsProps = {
  /** Starter categories with their suggested services (plain data from the server). */
  catalog: readonly CategoryEntry[];
  defaultCategory?: string;
  defaultServices?: readonly string[];
  /** Provenance tags, e.g. "From Google", shown next to the labels. */
  categoryBadge?: string;
  servicesBadge?: string;
  /** Rendered between the category and the services (e.g. the business-type cards). */
  children?: ReactNode;
};

/**
 * Category + services on ONE screen. The category is typed here, so the
 * service suggestions must follow it live — that needs state, which is why this
 * is a client leaf. Free-text categories simply get no suggestions (never a
 * guess). Everything still submits as plain form fields to a server action.
 */
export function CategoryServicesFields({
  catalog,
  defaultCategory = "",
  defaultServices,
  categoryBadge,
  servicesBadge,
  children,
}: CategoryServicesFieldsProps) {
  const [category, setCategory] = useState(defaultCategory);

  const needle = category.trim().toLowerCase();
  const suggestions =
    catalog.find((entry) => entry.label.toLowerCase() === needle)?.services ?? [];

  return (
    <>
      <Field
        label="What kind of business is it?"
        htmlFor="category"
        badge={categoryBadge}
      >
        <input
          id="category"
          name="category"
          list="category-options"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          placeholder="Start typing, e.g. Salon, Plumber, Clinic"
          autoComplete="off"
          required
          className={inputClass}
        />
        <datalist id="category-options">
          {catalog.map((entry) => (
            <option key={entry.label} value={entry.label} />
          ))}
        </datalist>
      </Field>

      {children}

      <Field
        label="What do you offer?"
        htmlFor="service-draft"
        hint="Add a few. Prices and details can wait."
        badge={servicesBadge}
      >
        <ServiceInput defaultServices={defaultServices} suggestions={suggestions} />
      </Field>
    </>
  );
}
