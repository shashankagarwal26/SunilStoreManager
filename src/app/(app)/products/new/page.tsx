import type { Metadata } from "next";
import { ProductForm } from "@/components/products/ProductForm";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { EMPTY_PRODUCT_FORM } from "@/lib/form-initial";
import { getCategories, getUnits } from "@/lib/services/products";

export const metadata: Metadata = { title: "Naya product" };

export default async function NewProductPage() {
  await requireUser();
  const db = getDb();
  const categories = getCategories(db);
  const units = getUnits(db);

  return (
    <div>
      <PageHeader
        title="Naya product"
        description="Product ki pehchaan, base unit, rates aur pack sizes bharein. Code khaali chhodne par agla PRD-xxxx code mil jayega."
        backHref="/products"
        backLabel="Products"
      />
      <div className="max-w-5xl">
        <ProductForm initial={EMPTY_PRODUCT_FORM} categories={categories} units={units} />
      </div>
    </div>
  );
}
