import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { History, IndianRupee, Languages, LockKeyhole, Store } from "lucide-react";
import { LoginForm, type DemoLogin } from "@/components/LoginForm";
import { firstParam } from "@/lib/actions/helpers";
import { getCurrentUser, safeNextPath } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/labels";

export const metadata: Metadata = { title: "Login" };

function envOr(key: string, fallback: string): string {
  const value = process.env[key];
  return value && value.trim() ? value.trim() : fallback;
}

/** Demo credential hints show in development, or in production when explicitly enabled. */
function demoLoginsEnabled(): boolean {
  const flag = process.env.SHOW_DEMO_LOGINS?.trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return process.env.NODE_ENV !== "production";
}

const HIGHLIGHTS = [
  {
    icon: Languages,
    title: "Hinglish pehle",
    detail: "Product names Hinglish mein; Hindi naam se Hinglish transliteration ka suggestion.",
  },
  {
    icon: IndianRupee,
    title: "Har customer ka apna rate",
    detail: "Effective-dated customer rates, wholesale/retail tiers aur unit conversion se derived price.",
  },
  {
    icon: History,
    title: "Har badlav record hota hai",
    detail: "Append-only audit log — kisne, kab, kya badla. Owner aur Operator dono ke liye.",
  },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = firstParam(params.next);
  const notice = firstParam(params.notice);
  const error = firstParam(params.error);

  const user = await getCurrentUser();
  if (user) redirect(safeNextPath(next));

  const demoAccounts: DemoLogin[] = demoLoginsEnabled()
    ? [
        {
          name: envOr("SEED_OWNER_NAME", "Father"),
          roleLabel: ROLE_LABELS.owner,
          email: envOr("SEED_OWNER_EMAIL", "owner@sunilstore.test"),
          password: envOr("SEED_OWNER_PASSWORD", "Owner@12345"),
        },
        {
          name: envOr("SEED_OPERATOR_NAME", "Somesh"),
          roleLabel: ROLE_LABELS.operator,
          email: envOr("SEED_OPERATOR_EMAIL", "somesh@sunilstore.test"),
          password: envOr("SEED_OPERATOR_PASSWORD", "Somesh@12345"),
        },
      ]
    : [];

  return (
    <div className="login-surface min-h-dvh">
      <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-10 px-5 py-8 sm:px-8 lg:flex-row lg:items-center lg:gap-16 lg:py-12">
        {/* Brand / story panel */}
        <section className="min-w-0 flex-1 text-white">
          <div className="flex items-center gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-saffron-300 to-saffron-500 text-brand-950 shadow-lg shadow-black/25">
              <Store className="size-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-base font-bold leading-tight">Sunil Store Manager</p>
              <p className="text-sm text-white/60">Sunil Provision Store · Jhansi</p>
            </div>
          </div>

          <h1 className="mt-9 max-w-xl text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-[42px]">
            Dukaan ka hisaab,
            <br />
            <span className="text-saffron-300">ek hi jagah.</span>
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-white/70 sm:text-base">
            Products, customers aur unke apne rates — sab ek simple app mein. Father (Owner) aur
            Somesh (Operator) ek saath kaam kar sakte hain, aur har badlav audit log mein safe
            rehta hai.
          </p>

          <ul className="mt-8 hidden max-w-lg space-y-3 lg:block">
            {HIGHLIGHTS.map((item) => (
              <li
                key={item.title}
                className="flex items-start gap-3 rounded-2xl bg-white/5 p-3.5 ring-1 ring-inset ring-white/10"
              >
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-saffron-400/15 text-saffron-300">
                  <item.icon className="size-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-white/60">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Login card */}
        <section className="w-full lg:max-w-[440px]">
          <div className="rounded-3xl border border-white/20 bg-white p-6 shadow-2xl shadow-black/30 sm:p-8">
            <div className="mb-5 flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <LockKeyhole className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900">Wapas swagat hai</h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  Apne email aur password se sign in karein.
                </p>
              </div>
            </div>

            <LoginForm next={next} demoAccounts={demoAccounts} />
          </div>

          <p className="mt-4 px-2 text-center text-xs leading-relaxed text-white/50">
            {notice
              ? notice
              : error
                ? error
                : "Sunil Provision Store · Jhansi · Tally Prime ke saath chalne wala business app"}
          </p>
        </section>
      </div>
    </div>
  );
}
