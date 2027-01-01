import Link from "next/link";
import { PublicShell } from "@/components/public/PublicShell";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/java-8-auf-17-migrieren/");

export default function Page() {
  return <PublicShell>
    <article lang="de" className="panel mx-auto my-8 w-[calc(100%-2rem)] max-w-3xl space-y-4 p-5 sm:p-8">
      <Link href="/guides/java-8-to-17-checklist/" hrefLang="en" className="text-link underline">English checklist</Link>
      <h1 className="text-3xl font-bold">Java 8 auf 17 migrieren</h1>
      <p>Trennen Sie den Wechsel der Laufzeit vom Umbau des Builds. So lässt sich bei einem Fehler feststellen, ob die JVM, ein Plugin oder eine Bibliothek dafür verantwortlich ist.</p>
      <h2 className="text-xl font-bold">1. Einen Vergleichslauf sichern</h2>
      <p>Halten Sie die Versionen von JDK, Maven oder Gradle, die Startparameter und das Containerimage fest. Speichern Sie für einen typischen Auftrag die Eingabedaten und die erwartete Ausgabe. Prüfen Sie auch Datumsformate, Zeitzonen und Rundungen.</p>
      <h2 className="text-xl font-bold">2. Das vorhandene Paket mit Java 17 testen</h2>
      <p>Starten Sie das unter Java 8 gebaute Paket in einer isolierten Testumgebung mit Java 17. Entfernen Sie veraltete JVM-Optionen einzeln. Prüfen Sie mit <code className="break-all">jdeps --jdk-internals app.jar</code>, welche internen APIs das Paket direkt verwendet. Dynamische Zugriffe per Reflection sehen Sie erst beim Ausführen der betroffenen Funktionen.</p>
      <h2 className="text-xl font-bold">3. Abhängigkeiten und Build umstellen</h2>
      <p>Fehlt etwa JAXB, prüfen Sie, welche XML-Bibliothek und welcher Namensraum zur Anwendung passen. Testen Sie den Austausch anhand gespeicherter XML-Beispiele. Aktualisieren Sie bei blockierten reflektiven Zugriffen zuerst die betroffene Bibliothek. Dokumentieren Sie für jede vorübergehende Modulfreigabe, wann sie wieder entfernt werden kann.</p>
      <p>Stellen Sie anschließend den Build und die Testumgebung auf JDK 17 um. Prüfen Sie im CI-Protokoll die tatsächlich verwendete Java-Version und führen Sie einen vollständigen Build ohne zwischengespeicherte Klassen aus.</p>
      <h2 className="text-xl font-bold">4. Freigabe und Rückkehr planen</h2>
      <p>Vergleichen Sie Ergebnisse, Fehlerraten, Speicherverbrauch und Antwortzeiten unter gleicher Last. Behalten Sie das bisherige Image samt Konfiguration. Üben Sie die Rückkehr zur vorherigen Version und prüfen Sie, ob diese neu geschriebene Daten noch lesen kann.</p>
    </article>
  </PublicShell>;
}
