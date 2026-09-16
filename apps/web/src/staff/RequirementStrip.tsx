import { CARD_GROUPS, groupStatus } from "@shared/pathway.js";
import type { Requirement } from "../lib/store";

export default function RequirementStrip({ requirements }: { requirements: Requirement[] }) {
  return (
    <ul className="req-strip">
      {CARD_GROUPS.map((group) => {
        const status = groupStatus(requirements, group.key);
        if (status === "empty") return null;
        return (
          <li key={group.key} className={`req-mark ${status}`} title={group.short}>
            <span aria-hidden="true">{status === "complete" ? "✓" : status === "current" ? "●" : "○"}</span>
            {group.short}
          </li>
        );
      })}
    </ul>
  );
}
