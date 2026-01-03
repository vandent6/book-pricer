import { scrapeBookDepot } from '../../services/bookDepot';
import { getEbayMarketData } from '../../services/ebay';
import fs from 'fs';
import path from 'path';

export const config = {
	api: {
		bodyParser: false, // Disabling body parsing implementation not strictly necessary here but good practice for streams sometimes
		responseLimit: false,
	},
};

export default async function handler(req, res) {
	if (req.method !== 'GET' && req.method !== 'POST') {
		return res.status(405).json({ message: 'Method not allowed' });
	}

	// Set headers for streaming response
	res.setHeader('Content-Type', 'application/json');
	// Note: We use application/json with line separation (NDJSON) heavily here, 
	// or we could use 'text/event-stream'. Let's stick to simple chunked JSON lines for the fetch reader.
	// Actually, standard chunked encoding works with just writing strings.
	res.setHeader('Transfer-Encoding', 'chunked');
	res.setHeader('Cache-Control', 'no-cache');
	res.setHeader('Connection', 'keep-alive');

	const sendEvent = (data) => {
		res.write(JSON.stringify(data) + '\n');
	};

	try {
		// 1. Scrape BookDepot
		sendEvent({ type: 'status', message: 'Scraping BookDepot (this may take a moment)...' });
		const books = await scrapeBookDepot();

		if (!books || books.length === 0) {
			sendEvent({ type: 'error', message: 'BookDepot scrape returned 0 items.' });
			res.end();
			return;
		}

		sendEvent({ type: 'status', message: `Found ${books.length} books. Starting market analysis...` });

		const enrichedBooks = [];
		const BATCH_LIMIT = 100; // Scanning up to 100 items (or all)

		// 2. Process items
		// We will process them sequentially to avoid getting rate-limited too hard by eBay or the cloud environment
		const count = Math.min(books.length, BATCH_LIMIT);

		for (let i = 0; i < count; i++) {
			const book = books[i];

			// Fetch eBay Data
			let ebayData = { averagePrice: 0, soldCount: 0 };
			if (book.isbn) {
				ebayData = await getEbayMarketData(book.isbn);
			}

			// 3. Logic: Calculate Profit
			const sellingPrice = ebayData.averagePrice;
			const fees = (sellingPrice * 0.15); // Updated to 15% flat for eBay fees
			const shipping = 5.00; // Estimated shipping label
			const materialCost = 1.00; // Shipping materials
			const totalCost = book.buyPrice + fees + shipping + materialCost;
			const netProfit = sellingPrice - totalCost;
			const roi = book.buyPrice > 0 ? (netProfit / book.buyPrice) * 100 : 0;
			const isWorthIt = netProfit > 5 && roi > 30 && ebayData.soldCount > 0;

			const enrichedBook = {
				...book,
				ebayData,
				analysis: {
					shippingEstimate: shipping,
					feesEstimate: parseFloat(fees.toFixed(2)),
					netProfit: parseFloat(netProfit.toFixed(2)),
					roi: parseFloat(roi.toFixed(1)),
					isWorthIt
				},
				scannedAt: new Date().toISOString()
			};

			enrichedBooks.push(enrichedBook);

			// Send Progress Event
			sendEvent({
				type: 'progress',
				current: i + 1,
				total: count,
				message: `Scanned ${i + 1}/${count}: ${book.title}`,
				lastBook: enrichedBook
			});
		}

		// 4. Save to JSON
		const dataDir = path.join(process.cwd(), 'data');
		if (!fs.existsSync(dataDir)) {
			fs.mkdirSync(dataDir);
		}
		const filePath = path.join(dataDir, 'books.json');
		fs.writeFileSync(filePath, JSON.stringify(enrichedBooks, null, 2));

		sendEvent({ type: 'complete', count: enrichedBooks.length, data: enrichedBooks });
		res.end();

	} catch (error) {
		console.error('API Error:', error);
		sendEvent({ type: 'error', message: error.message });
		res.end();
	}
}
