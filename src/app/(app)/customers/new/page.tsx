import type { Metadata } from "next";
import { CustomerForm } from "@/components/customers/CustomerForm";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth/session";
import { EMPTY_CUSTOMER_FORM } from "@/lib/form-initial";
import { canEditOpeningBalance } from "@/lib/permissions";

export const metadata: Metadata = { title: "Naya customer" };

export default async function NewCustomerPage() {
  const user = await requireUser();

  return (
    <div>
      <PageHeader
        title="Naya customer"
        description="Customer ki jaankari aur price tier bharein. Opening balance aur credit limit sirf Owner set kar sakta hai."
        backHref="/customers"
        backLabel="Customers"
      />
      <div className="max-w-4xl">
        <CustomerForm
          initial={EMPTY_CUSTOMER_FORM}
          canEditAccounting={canEditOpeningBalance(user)}
        />
      </div>
    </div>
  );
}
