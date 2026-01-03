import Head from 'next/head';
import { useState, useEffect } from 'react';

export default function Home() {
	const [books, setBooks] = useState([]);
	const [loading, setLoading] = useState(false);
	const [scanStatus, setScanStatus] = useState('');
	const [progress, setProgress] = useState({ current: 0, total: 0 });
	const [lastScan, setLastScan] = useState(null);

	// Load initial data
	useEffect(() => {
		// Fetch persisted data
		const loadInit = async () => {
			try {
				const res = await fetch('/api/data');
				const json = await res.json();
				if (json && Array.isArray(json)) {
					setBooks(json);
					if (json.length > 0) setLastScan(json[0].scannedAt);
				}
			} catch (err) {
				console.error("Failed to load initial data", err);
			}
		};
		loadInit();
	}, []);

	const handleScan = async () => {
		setLoading(true);
		setBooks([]); // Clear previous results
		setScanStatus('Initializing scan...');
		setProgress({ current: 0, total: 0 });

		try {
			const response = await fetch('/api/scan', { method: 'POST' });
			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let done = false;

			while (!done) {
				const { value, done: isDone } = await reader.read();
				done = isDone;
				if (value) {
					const chunk = decoder.decode(value, { stream: true });
					const lines = chunk.split('\n').filter(line => line.trim() !== '');

					for (const line of lines) {
						try {
							const event = JSON.parse(line);

							if (event.type === 'status') {
								setScanStatus(event.message);
							} else if (event.type === 'progress') {
								setProgress({ current: event.current, total: event.total });
								setScanStatus(event.message);
								// Optionally add book to list immediately
								if (event.lastBook) {
									setBooks(prev => [...prev, event.lastBook]);
								}
							} else if (event.type === 'complete') {
								setScanStatus('Scan complete!');
								if (event.data && event.data.length > 0) setLastScan(event.data[0].scannedAt);
							} else if (event.type === 'error') {
								console.error(event.message);
								setScanStatus('Error: ' + event.message);
							}
						} catch (e) {
							console.error('Error parsing stream chunks', e);
						}
					}
				}
			}
		} catch (err) {
			console.error(err);
			setScanStatus('Scan failed connection.');
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="container">
			<Head>
				<title>Book Pricer Dashboard</title>
				<meta name="description" content="Arbitrage Dashboard" />
			</Head>

			<header className="header">
				<h1>BookPricer <span>Arbitrage</span></h1>
				<div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
					{loading && (
						<div className="scan-status">
							<span className="spinner"></span>
							{scanStatus}
							{progress.total > 0 && ` (${Math.round((progress.current / progress.total) * 100)}%)`}
						</div>
					)}
					<button className="btn-primary" onClick={handleScan} disabled={loading}>
						{loading ? 'Stop / Scanning...' : 'Start New Scan'}
					</button>
				</div>
			</header>

			<main>
				{lastScan && !loading && <p className="meta">Last Scan: {new Date(lastScan).toLocaleString()}</p>}
				{loading && progress.total > 0 && (
					<div className="progress-bar-container">
						<div className="progress-bar" style={{ width: `${(progress.current / progress.total) * 100}%` }}></div>
					</div>
				)}

				<div className="table-container">
					<table className="data-table">
						<thead>
							<tr>
								<th>Cover</th>
								<th>Details</th>
								<th>Prices (Buy / List)</th>
								<th>eBay Market</th>
								<th>Analysis</th>
								<th>Status</th>
							</tr>
						</thead>
						<tbody>
							{books.map((book, idx) => (
								<tr key={idx} className={book.analysis.isWorthIt ? 'row-positive' : ''}>
									<td>
										<img src={book.coverImage} alt={book.title} className="t-cover" />
									</td>
									<td>
										<div className="t-title">{book.title}</div>
										<div className="t-sub">{book.author}</div>
										<div className="t-meta">{book.publisher} • {book.binding}</div>
										<div className="t-isbn">{book.isbn}</div>
									</td>
									<td>
										<div className="price-buy">${book.buyPrice.toFixed(2)}</div>
										<div className="price-list">List: ${book.listPrice.toFixed(2)}</div>
									</td>
									<td>
										<div className="ebay-price">${book.ebayData.averagePrice.toFixed(2)} avg</div>
										<div className="ebay-sold">{book.ebayData.soldCount} sold</div>
									</td>
									<td>
										<div className={`profit ${book.analysis.netProfit > 0 ? 'pos' : 'neg'}`}>
											${book.analysis.netProfit.toFixed(2)} Profit
										</div>
										<div className="roi">{book.analysis.roi.toFixed(1)}% ROI</div>
									</td>
									<td>
										{book.analysis.isWorthIt ? (
											<span className="badge badge-success">WORTH IT</span>
										) : (
											<span className="badge badge-neutral">PASS</span>
										)}
									</td>
								</tr>
							))}
							{books.length === 0 && !loading && (
								<tr>
									<td colSpan="6" style={{ textAlign: 'center', padding: '2rem' }}>
										No data. Click "Start New Scan" to begin.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>
			</main>
		</div>
	);
}
