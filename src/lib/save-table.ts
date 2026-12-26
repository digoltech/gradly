import {
  csvField,
  type ExportFormat,
  type TableColumn,
  type TableRecord,
} from "./table-data";

const htmlText = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ] ?? character,
  );

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function saveTable({
  format,
  title,
  columns,
  rows,
  summary,
  filters,
}: {
  format: ExportFormat;
  title: string;
  columns: TableColumn[];
  rows: TableRecord[];
  summary: string;
  filters: string[];
}) {
  const name =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "table";
  const filename = `gradmy-${name}.${format}`;
  const headers = columns.map((column) => column.label);
  const values = rows.map((row) =>
    columns.map((column) => row.cells[column.key] ?? null),
  );
  const generated = new Date().toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
  const notes = [summary, `Generated ${generated} (Asia/Kolkata)`, ...filters];

  if (format === "csv") {
    const csv = [headers, ...values]
      .map((row) => row.map(csvField).join(","))
      .join("\r\n");
    save(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
      filename,
    );
    return;
  }
  if (format === "html") {
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${htmlText(title)} | Gradmy</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:2rem;color:#172136}table{border-collapse:collapse;width:100%}th,td{padding:.6rem;border:1px solid #d3d8df;text-align:left;vertical-align:top}th{background:#eaf0ff}tbody tr:nth-child(even){background:#f7f8fa}</style>
<h1>${htmlText(title)}</h1><p>${notes.map(htmlText).join("<br>")}</p>
<table><thead><tr>${headers.map((label) => `<th scope="col">${htmlText(label)}</th>`).join("")}</tr></thead>
<tbody>${values.map((row) => `<tr>${row.map((value) => `<td>${htmlText(value)}</td>`).join("")}</tr>`).join("")}</tbody></table></html>`;
    save(new Blob([html], { type: "text/html;charset=utf-8" }), filename);
    return;
  }
  if (format === "xlsx") {
    const { default: write } = await import("write-excel-file/browser");
    await write([
      {
        sheet: "Records",
        data: [
          headers.map((value) => ({
            value,
            fontWeight: "bold" as const,
            backgroundColor: "#EAF0FF",
          })),
          ...values,
        ],
      },
      {
        sheet: "Export details",
        data: [[title], ...notes.map((note) => [note])],
      },
    ]).toFile(filename);
    return;
  }

  const [{ default: pdf }, { default: fonts }] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  pdf.addVirtualFileSystem(fonts);
  const blob = await pdf
    .createPdf({
      info: { title, author: "Gradmy" },
      pageOrientation: columns.length > 4 ? "landscape" : "portrait",
      defaultStyle: { fontSize: 9 },
      content: [
        { text: title, fontSize: 20, bold: true, margin: [0, 0, 0, 8] },
        { text: notes.join("\n"), color: "#526071", margin: [0, 0, 0, 14] },
        {
          layout: "lightHorizontalLines",
          table: {
            headerRows: 1,
            widths: headers.map(() => "*"),
            body: [
              headers.map((text) => ({
                text,
                bold: true,
                fillColor: "#EAF0FF",
              })),
              ...values.map((row) => row.map((value) => String(value ?? ""))),
            ],
          },
        },
      ],
    })
    .getBlob();
  save(blob, filename);
}
