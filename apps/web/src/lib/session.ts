export type StaffRole =
  | "national_administrator"
  | "regional_administrator"
  | "credentialing_manager"
  | "red"
  | "district_director";

import { accountToSession, findAccount } from "./accounts";
import { findApplicantAccount } from "./applicantAccounts";
import { listApplications } from "./store";

export type SessionUser = {
  email: string;
  name: string;
  role: StaffRole | "app