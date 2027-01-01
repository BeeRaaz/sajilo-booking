import { requireUser } from "@/lib/auth/dal";

export default async function DashboardPage() {
  // Layouts do not run again when moving between pages, so every page checks
  // for itself. It costs nothing extra: the answer is shared within a request.
  const user = await requireUser();

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">
        Welcome, {user.firstName}
      </h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Your businesses will appear here.
      </p>
    </>
  );
}
