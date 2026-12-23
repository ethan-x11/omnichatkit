import Link from "next/link";
import { ArrowLeft, MessagesSquare } from "lucide-react";
import "omnichatkit/styles.css";
import { ThemeLab } from "./theme-lab";
import styles from "./lab.module.css";

export const metadata = { title: "Theme playground · OmniChatKit" };

export default function LabPage() {
  return (
    <>
      <header>
        <div className={styles.bar}>
          <span className="logo"><MessagesSquare size={22} /></span>
          <strong>OmniChatKit</strong>
          <span className={styles.divider}>/</span>
          <span className={styles.lab}>UI lab</span>
          <Link href="/"><ArrowLeft size={16} /> Package explorer</Link>
        </div>
      </header>
      <main className={styles.main}>
        <ThemeLab />
      </main>
    </>
  );
}
