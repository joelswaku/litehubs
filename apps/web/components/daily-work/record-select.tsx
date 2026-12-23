"use client";
import { MODULE_LABEL, RECORD_OPTIONS, type RecordModule } from "@/lib/farm-records";

/** "module:resource" picker for a farm-record checklist point. */
export function RecordSelect({ id, fr, name = "record", defaultValue, value, onChange }: { id: string; fr: boolean; name?: string; defaultValue?: string; value?: string; onChange?: (value: string) => void }) {
  const controlled = value !== undefined ? { value, onChange: (event: React.ChangeEvent<HTMLSelectElement>) => onChange?.(event.target.value) } : { defaultValue };
  return (
    <select id={id} name={name} required {...controlled} className="h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm">
      {(Object.keys(RECORD_OPTIONS) as RecordModule[]).map((module) => (
        <optgroup key={module} label={fr ? MODULE_LABEL[module][0] : MODULE_LABEL[module][1]}>
          {RECORD_OPTIONS[module].map(([resource, french, english]) => (
            <option key={resource} value={`${module}:${resource}`}>{fr ? french : english}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
