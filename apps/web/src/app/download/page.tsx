import Link from "next/link";

import { Logo } from "../../components/logo";
import { APK_URL, APK_VERSION } from "../../lib/download";

export const metadata = {
  title: "Download Bujhchi for Android",
  description: "Install the Bujhchi student app for Android.",
};

export default function DownloadPage() {
  return (
    <div className="page-shell landing">
      <header className="landing-nav">
        <Link href="/" aria-label="Bujhchi home"><Logo size={20} /></Link>
        <nav className="landing-nav-links">
          <Link href="/login" className="landing-nav-link">Log in</Link>
        </nav>
      </header>
      <main className="download-main">
        <section className="download-hero">
          <h1 className="serif download-title landing-reveal landing-delay-0">Get the Bujhchi app</h1>
          <p className="download-lede landing-reveal landing-delay-1">For Android phones. Tap below to download, then open the file to install. Your teacher will give you a batch code to enter inside the app.</p>
          <div className="download-card landing-reveal landing-delay-2">
            <a className="btn btn-primary btn-block" href={APK_URL} download>Download for Android (.apk)</a>
            <span className="download-version">Version: {APK_VERSION}</span>
          </div>
        </section>
        <section className="download-install landing-reveal landing-delay-3">
          <h2 className="landing-section-title">How to install</h2>
          <ol className="download-steps">
            <li className="download-step">
              <span className="download-step-num">1</span>
              <span>Tap "Download for Android" above and wait for the file to finish.</span>
            </li>
            <li className="download-step">
              <span className="download-step-num">2</span>
              <span>Open the downloaded <code>.apk</code> file. Check your notifications or Downloads.</span>
            </li>
            <li className="download-step">
              <span className="download-step-num">3</span>
              <span>If Android warns about "unknown sources", tap <strong>Settings</strong>, choose <strong>Allow from this source</strong>, then go back and install.</span>
            </li>
            <li className="download-step">
              <span className="download-step-num">4</span>
              <span>Open Bujhchi, create your student account, and enter your batch code.</span>
            </li>
          </ol>
        </section>
        <p className="download-note landing-reveal landing-delay-4">iPhone is not supported yet. On a computer? Open this page on your Android phone instead. The file only installs on Android.</p>
      </main>
      <footer className="landing-footer">
        <Logo size={16} />
        <span className="landing-footnote">Teacher-led grading for O/A-Level batches</span>
      </footer>
    </div>
  );
}
