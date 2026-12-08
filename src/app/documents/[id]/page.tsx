import React, { use } from "react";
import DocumentEditor from "@/components/DocumentEditor";

export default function EditDocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <DocumentEditor mode="edit" documentId={id} />;
}
