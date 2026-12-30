export type BookListing = {
  id: number;
  submissionId: number;
  title: string;
  author: string;
  category: string;
  classLevel: string;
  condition: string;
  description: string | null;
  photoUrls: string[];
  sellerName: string;
  price: number;
  sellerCertified: boolean;
  isPriority: boolean;
  availability: "available" | "reserved" | "sold";
  createdAt: Date;
  updatedAt: Date;
};

export const PLATFORM_FEE_RUPEES = 15;
export const DELIVERY_MINIMUM_RUPEES = 10;
export const DELIVERY_RUPEES_PER_KILOMETRE = 2;

export const formatRupees = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

export const whatsappLink = (number: string, message: string) => {
  const digits = number.replace(/\D/g, "");
  if (!digits) return "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
};
