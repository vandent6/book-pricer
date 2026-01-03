import fs from 'fs';
import path from 'path';

export default function handler(req, res) {
	const dataDir = path.join(process.cwd(), 'data');
	const filePath = path.join(dataDir, 'books.json');

	if (fs.existsSync(filePath)) {
		try {
			const fileData = fs.readFileSync(filePath, 'utf-8');
			const json = JSON.parse(fileData);
			res.status(200).json(json);
		} catch (err) {
			res.status(500).json({ error: 'Failed to parse data' });
		}
	} else {
		res.status(200).json([]);
	}
}
