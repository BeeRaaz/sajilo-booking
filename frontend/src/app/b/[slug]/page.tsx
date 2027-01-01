import type { Metadata } from "next";

import { BookingFlow } from "@/components/booking/booking-flow";
import { mutedText, panel } from "@/components/ui/styles";
import { getPublicBusiness } from "@/lib/booking/data";

export async function generateMetadata({
  params,
}: PageProps<"/b/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const business = await getPublicBusiness(slug);

  return {
    title: `Book ${business.name}`,
    description: `Book an appointment with ${business.name} online: choose a service, a day and a time.`,
  };
}

export default async function PublicBusinessPage({
  params,
}: PageProps<"/b/[slug]">) {
  const { slug } = await params;
  const business = await getPublicBusiness(slug);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">{business.name}</h1>

      {business.services.length === 0 ? (
        <div className={`${panel} text-center`}>
          <p className="font-medium">Nothing to book yet.</p>
          <p className={`mt-1 ${mutedText}`}>
            {business.name} has not added any services. Please check back later.
          </p>
        </div>
      ) : (
        <BookingFlow business={business} />
      )}

      <p className={`text-sm ${mutedText}`}>Bookings by Sajilo Booking</p>
    </main>
  );
}
