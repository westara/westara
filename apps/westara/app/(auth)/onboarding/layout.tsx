import { FullClientMessagesProvider } from "@/components/captain/full-client-messages-provider";

export default function FullMessagesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <FullClientMessagesProvider>{children}</FullClientMessagesProvider>;
}
