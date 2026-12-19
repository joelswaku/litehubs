/**
 * Rich learning components (matching, sorting, scenario…): what the learner
 * receives and how the server grades an answer. Correct answers never leave
 * the server: matching targets and sorting items get opaque ids derived from
 * the block, and are shuffled in a stable order.
 */
import { createHash } from "node:crypto";
import { passiveBlockTypes } from "./lms.validation";

type Row = Record<string, unknown>;

const rows = (value: unknown): Row[] =>
  Array.isArray(value)
    ? value.filter((item): item is Row => Boolean(item) && typeof item === "object")
    : [];
const str = (value: unknown) => String(value ?? "").trim();

/** Opaque, stable id: the learner cannot tell which target belongs to which prompt. */
export function opaqueId(blockId: string, key: string) {
  return createHash("sha256").update(`${blockId}:${key}`).digest("hex").slice(0, 12);
}

/** SQL list of the reading blocks that never need a validation, e.g. ('heading','text'). */
export const passiveTypesSql = `(${passiveBlockTypes.map((type) => `'${type}'`).join(",")})`;

/**
 * Number of things still missing before a lesson is complete: required
 * activities not done, plus 1 while the learner has not reached the end of
 * the lesson (its last block has never been opened).
 */
export const lessonIncompleteSql = (lessonParam: string, assignmentParam: string) => `
  SELECT (
    COUNT(b.id) FILTER (
      WHERE ((b.is_required AND b.block_type NOT IN ${passiveTypesSql})
             OR b.content->>'requireCompletion' = 'true')
        AND (p.completed_at IS NULL OR (b.block_type='acknowledgment' AND p.acknowledged_at IS NULL))
    )
    + CASE WHEN COUNT(b.id) > 0
             AND NOT COALESCE((array_agg(p.opened_at IS NOT NULL OR p.completed_at IS NOT NULL ORDER BY b.sort_order DESC, b.created_at DESC))[1], false)
           THEN 1 ELSE 0 END
  )::text AS incomplete
    FROM training_content_blocks b
    LEFT JOIN training_assignment_content_progress p
      ON p.organization_id=b.organization_id AND p.assignment_id=${assignmentParam} AND p.block_id=b.id
   WHERE b.organization_id=$1 AND b.lesson_id=${lessonParam}`;

/** Content sent to the learner for a component: answers removed or hidden. */
export function learnerContent(blockId: string, type: string, content: Row): Row {
  if (type === "matching") {
    const pairs = rows(content.pairs);
    return {
      instructions: content.instructions ?? null,
      prompts: pairs.map((pair) => ({ id: str(pair.id), label: str(pair.left) })),
      targets: pairs
        .map((pair) => ({ id: opaqueId(blockId, `match:${str(pair.id)}`), label: str(pair.right) }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    };
  }
  if (type === "sorting") {
    const items = rows(content.items);
    return {
      instructions: content.instructions ?? null,
      items: items
        .map((item) => ({ id: opaqueId(blockId, `sort:${str(item.id)}`), label: str(item.label) }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    };
  }
  return content;
}

export type InteractionAnswer = {
  pairs?: Record<string, string>;
  order?: string[];
  path?: string[];
};
export type InteractionResult = {
  correct: boolean;
  /** Per prompt (matching) or per position (sorting): right or wrong. */
  details: Record<string, boolean>;
  /** Scenario: the ending reached. */
  outcome?: string;
  feedback?: string | null;
};

/** Grades a matching, sorting or scenario answer. */
export function gradeInteraction(
  blockId: string,
  type: string,
  content: Row,
  answer: InteractionAnswer | undefined,
): InteractionResult | null {
  if (!answer) return null;
  if (type === "matching") {
    const pairs = rows(content.pairs);
    const details: Record<string, boolean> = {};
    for (const pair of pairs) {
      const id = str(pair.id);
      details[id] = answer.pairs?.[id] === opaqueId(blockId, `match:${id}`);
    }
    return { correct: pairs.length > 0 && Object.values(details).every(Boolean), details };
  }
  if (type === "sorting") {
    const expected = rows(content.items).map((item) => opaqueId(blockId, `sort:${str(item.id)}`));
    const order = answer.order ?? [];
    const details: Record<string, boolean> = {};
    expected.forEach((id, index) => {
      details[String(index)] = order[index] === id;
    });
    return {
      correct: expected.length > 0 && order.length === expected.length && Object.values(details).every(Boolean),
      details,
    };
  }
  if (type === "scenario") {
    const nodes = new Map(rows(content.nodes).map((node) => [str(node.id), node]));
    let current = nodes.get(str(content.startId)) ?? rows(content.nodes)[0];
    let feedback: string | null = null;
    for (const choiceId of answer.path ?? []) {
      if (!current) break;
      const choice = rows(current.choices).find((item) => str(item.id) === choiceId);
      if (!choice) return { correct: false, details: {}, outcome: "invalid", feedback: null };
      feedback = str(choice.feedback) || null;
      current = nodes.get(str(choice.next));
    }
    if (!current || rows(current.choices).length > 0)
      return { correct: false, details: {}, outcome: "unfinished", feedback };
    const outcome = str(current.outcome) || "success";
    return { correct: outcome === "success", details: {}, outcome, feedback };
  }
  return null;
}
