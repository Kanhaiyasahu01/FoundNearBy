import { z } from "zod";

/**
 * The anti-corruption layer's first step (rule 12): every vendor answer is parsed with these schemas before anything is
 * read from it. Unknown fields are dropped. Raw vendor JSON never leaves this folder.
 */

/** One task inside an answer. `data.tag` is the correlation key we sent, echoed back by the vendor. */
export const taskSchema = z.object({
  id: z.string().optional(),
  status_code: z.number(),
  status_message: z.string().optional(),
  cost: z.number().optional(),
  data: z.object({ tag: z.string().optional() }).nullable().optional(),
  result: z.array(z.unknown()).nullable().optional(),
});

/** The standard answer wrapper: an overall status, an overall cost and a list of tasks. */
export const envelopeSchema = z.object({
  status_code: z.number(),
  status_message: z.string().optional(),
  cost: z.number().optional(),
  tasks: z.array(taskSchema).nullable().optional(),
});

/** A parsed answer wrapper. */
export type Envelope = z.infer<typeof envelopeSchema>;
/** A parsed task. */
export type Task = z.infer<typeof taskSchema>;

const nullableString = z.string().nullable().optional();
const nullableNumber = z.number().nullable().optional();

/** One entry of a Maps result list. Only the fields we read are declared; the vendor omits empty ones. */
export const mapsItemSchema = z.object({
  type: z.string(),
  rank_group: nullableNumber,
  title: nullableString,
  place_id: nullableString,
  address: nullableString,
  category: nullableString,
  additional_categories: z.array(z.string()).nullable().optional(),
  rating: z
    .object({ value: nullableNumber, votes_count: nullableNumber })
    .nullable()
    .optional(),
});

/** One parsed Maps result entry. */
export type MapsItem = z.infer<typeof mapsItemSchema>;

/** The first element of a finished Maps task's result. */
export const mapsResultSchema = z.object({
  items: z.array(mapsItemSchema).nullable().optional(),
});

/** The account balance block of the free account call. */
export const userDataResultSchema = z.object({
  money: z.object({ balance: z.number() }),
});

/** One entry of the free locations list. */
export const locationEntrySchema = z.object({
  location_code: z.number(),
  location_name: z.string(),
  location_type: z.string(),
  country_iso_code: z.string().nullable().optional(),
  location_code_parent: z.number().nullable().optional(),
});

/** One entry of the free languages list. */
export const languageEntrySchema = z.object({
  language_name: z.string(),
  language_code: z.string(),
});
