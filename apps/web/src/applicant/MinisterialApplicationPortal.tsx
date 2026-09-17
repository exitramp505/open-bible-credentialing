import MinisterialApplication from "./MinisterialApplication";
import LiveMinisterialApplication from "./LiveMinisterialApplication";
import { getSession } from "../lib/session";

export default function MinisterialApplicationPortal() {
  if (!import.meta.env.DEV) return <LiveMinisterialApplication />;
  const localSession = getSession();
  if (localSession) return <MinisterialApplication />;
  return <LiveMinisterialApplication />;
}
