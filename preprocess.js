const fs = require('fs');
const path = require('path');

const inputFile = path.join(__dirname, 'e1fc6f6f-e499-478b-8200-1818a961760f.html');
const outputFile = path.join(__dirname, 'processed_biology_book.md');

try {
    const htmlContent = fs.readFileSync(inputFile, 'utf-8');

    const segments = htmlContent.split(/<br\s*\/?>/i);

    let currentChapter = 'Unknown';
    let currentPage = 'Unknown';
    let outputLines = [];

    const stripHtml = (html) => html.replace(/<[^>]*>?/gm, '').trim();

    for (let segment of segments) {
        let text = stripHtml(segment);
        if (!text) continue;

        const pageMatch = text.match(/^page\s+(\d+)/i) || text.match(/page\s+(\d+)$/i);
        if (pageMatch) {
            currentPage = pageMatch[1];
        }

        const chapterMatch = text.match(/^(?:Chapter|অধ্যায়)\s+([\d\w১-৯]+)/i);
        if (chapterMatch) {
            currentChapter = chapterMatch[1];
        }

        const formattedLine = `[Chapter: ${currentChapter}, Page: ${currentPage}]\n${text}`;
        outputLines.push(formattedLine);
    }

    fs.writeFileSync(outputFile, outputLines.join('\n\n'), 'utf-8');
    console.log(`Successfully processed! Output saved to: ${outputFile}`);
    console.log(`Total chunks extracted: ${outputLines.length}`);

} catch (err) {
    console.error('Error processing:', err);
}
