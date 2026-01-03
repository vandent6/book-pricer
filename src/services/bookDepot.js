const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

const BOOK_DEPOT_URL = 'https://www.bookdepot.com/Store/Browse?Nc=17&page=1&size=96&sort=relevance_1';

async function scrapeBookDepot() {
	console.log('Starting BookDepot scrape with stealth...');
	const browser = await puppeteer.launch({
		headless: "new",
		args: ['--no-sandbox', '--disable-setuid-sandbox']
	});
	const page = await browser.newPage();

	try {
		// Navigate with a slightly longer timeout
		await page.goto(BOOK_DEPOT_URL, { waitUntil: 'networkidle2', timeout: 90000 });

		// Wait for the grid to appear or potential Cloudflare to solve
		// If Cloudflare is present, it might take a moment.

		// Check for "Verify you are human"
		const content = await page.content();
		if (content.includes('Verify you are human') || content.includes('Just a moment')) {
			console.log('Detected Cloudflare challenge. Waiting...');
			await new Promise(r => setTimeout(r, 10000)); // Wait 10s for auto-solve
		}

		// Try to wait for the specific grid selector
		try {
			await page.waitForSelector('.grid-item, .product-item', { timeout: 15000 });
		} catch (e) {
			console.log('Timeout waiting for grid items. Dumping page title/structure check.');
			const title = await page.title();
			console.log('Page Title:', title);
		}

		const books = await page.evaluate(() => {
			const items = document.querySelectorAll('.grid-item');
			const results = [];

			items.forEach(item => {
				try {
					const caption = item.querySelector('.caption');
					if (!caption) return;

					// Title: h2 a
					const titleEl = caption.querySelector('h2 a');
					const title = titleEl ? titleEl.innerText.trim() : '';

					// Author: link with href Na=
					const authorEl = caption.querySelector('a[href*="Na="]');
					const author = authorEl ? authorEl.innerText.trim() : 'Unknown';

					// Publisher: link with href Npb=
					const publisherEl = caption.querySelector('a[href*="Npb="]');
					const publisher = publisherEl ? publisherEl.innerText.trim() : 'Unknown';

					// Binding: link with href Nb=
					const bindingEl = caption.querySelector('a[href*="Nb="]');
					let binding = bindingEl ? bindingEl.innerText.trim() : '';
					binding = binding.replace(/[()]/g, ''); // Remove parens

					// ISBN: Span containing "ISBN:"
					const smallSpans = caption.querySelectorAll('span.small');
					let isbn = '';
					smallSpans.forEach(span => {
						if (span.innerText.includes('ISBN:')) {
							isbn = span.innerText.replace('ISBN:', '').trim();
						}
					});

					// Prices
					// Structure: strong > strikethrough ($3.50), red ($1.75)
					// AND div.small > "List: $15.99 - Qty: 625"

					const cleanPrice = (txt) => txt ? parseFloat(txt.replace(/[^0-9.]/g, '')) : 0;

					const buyPriceEl = caption.querySelector('strong span[style*="color:#d1282f"]'); // Red price
					const buyPrice = cleanPrice(buyPriceEl?.innerText);

					// List Price usually in the small text "List: $15.99"
					let listPrice = 0;
					const quantityDiv = caption.querySelector('.dropdown .small');
					if (quantityDiv && quantityDiv.innerText.includes('List:')) {
						const parts = quantityDiv.innerText.split('-');
						const listPart = parts.find(p => p.includes('List:'));
						if (listPart) listPrice = cleanPrice(listPart);
					}

					// Fallback for list price: the strikethrough price if "List:" text not found
					const strikethroughEl = caption.querySelector('strong span[style*="text-decoration:line-through"]');
					const reducedFromPrice = cleanPrice(strikethroughEl?.innerText);

					if (listPrice == 0) listPrice = reducedFromPrice || buyPrice;

					// Use OpenLibrary Covers API (public, no key required)
					const coverImage = `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`;

					// Link
					const linkEl = item.querySelector('.grid-image a');
					const sourceUrl = linkEl ? linkEl.href : '';

					if (title && isbn) {
						results.push({
							title,
							isbn,
							author,
							binding,
							publisher,
							listPrice,
							buyPrice,
							reducedPrice: reducedFromPrice !== listPrice ? reducedFromPrice : null, // If different from list
							coverImage,
							sourceUrl
						});
					}
				} catch (err) {
					// Ignore individual item errors
				}
			});
			return results;
		});

		console.log(`Scraped ${books.length} books.`);
		return books;

	} catch (error) {
		console.error('Scraping error:', error);
		return [];
	} finally {
		await browser.close();
	}
}

module.exports = { scrapeBookDepot };
