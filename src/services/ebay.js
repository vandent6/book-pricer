const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

async function getEbayMarketData(isbn) {
	const url = `https://www.ebay.com/sch/i.html?_nkw=${isbn}&_sacat=0&LH_Sold=1&LH_Complete=1&_ipg=60`;

	const browser = await puppeteer.launch({
		headless: "new",
		args: ['--no-sandbox', '--disable-setuid-sandbox']
	});
	const page = await browser.newPage();

	try {
		await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36');
		await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

		// Standard eBay selectors
		// Results are usually in .s-item (inside .s-answer-region-main or #srp-river-results)

		const data = await page.evaluate(() => {
			const items = document.querySelectorAll('.s-item');
			const prices = [];

			items.forEach(item => {
				const titleEl = item.querySelector('.s-item__title');
				const title = titleEl ? titleEl.innerText : '';
				if (title.includes('Shop on eBay')) return;

				const priceEl = item.querySelector('.s-item__price');
				// Try to find "Sold date" to verify it's a sold listing
				// In sold search, prices are usually final.

				if (priceEl) {
					const txt = priceEl.innerText;
					// Parse price: "$20.00" -> 20.00
					const match = txt.match(/[\d,]+\.\d{2}/);
					if (match) {
						let num = parseFloat(match[0].replace(/,/g, ''));
						if (!isNaN(num)) prices.push(num);
					}
				}
			});

			if (prices.length === 0) return { averagePrice: 0, soldCount: 0 };

			const total = prices.reduce((a, b) => a + b, 0);
			const avg = total / prices.length;

			return {
				averagePrice: parseFloat(avg.toFixed(2)),
				soldCount: prices.length
			};
		});

		return { ...data, listingsUrl: url };

	} catch (error) {
		console.error(`Error scraping eBay for ${isbn}:`, error);
		return { averagePrice: 0, soldCount: 0, error: true };
	} finally {
		await browser.close();
	}
}

module.exports = { getEbayMarketData };
