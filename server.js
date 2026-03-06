require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { GoogleGenAI } = require('@google/genai');
const { withRetry } = require('./utils');

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 100, // Limit each IP to 100 requests per `window`
    standardHeaders: 'draft-7',
    legacyHeaders: false,
});

app.use('/api/chat', limiter);

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
});

/**
 * Validates the AI response to ensure it contains chapter and page numbers in citations.
 * @param {Object} response - The response from Gemini API.
 * @returns {boolean} - True if valid, false otherwise.
 */
const validateAiResponse = (response) => {
    try {
        const text = response.text;
        console.log("RAW AI RESPONSE:", text);

        if (text.includes("NO_ANSWER")) {
            return true;
        }

        // More robust regex to handle variations in spacing, brackets optional for source
        const citationRegex = /\*\*Source:\s*\[?(.*?)\]?,\s*Chapter:\s*(.*?),\s*Page:\s*(.*?)\*\*/g;
        let match;
        let foundCitation = false;

        while ((match = citationRegex.exec(text)) !== null) {
            foundCitation = true;
            const chapter = match[2]?.trim();
            const page = match[3]?.trim();

            if (!chapter || !page || chapter === '' || page === '') {
                console.log("Validation failed: Citation missing chapter or page number.");
                return false;
            }
        }

        if (!foundCitation) {
            console.log("Validation failed: No citations found in the response.");
            return false;
        }

        return true;
    } catch (e) {
        console.error("Validation error:", e);
        return false;
    }
};

let activeStoreName = process.env.FILE_STORE;

app.post('/api/chat', async (req, res) => {
    try {
        const { question, storeName } = req.body;
        const targetStore = storeName || activeStoreName;

        if (!question) {
            return res.status(400).json({ error: 'Question is required' });
        }

        if (!targetStore) {
            return res.status(400).json({ error: 'No textbook indexed yet' });
        }

        console.log(`Asking question: ${question}`);

        const response = await withRetry(() => ai.models.generateContent({
            model: "gemini-2.5-pro",
            contents: question,
            config: {
                systemInstruction: `You help users by providing insightful answers based on the uploaded training data; ALWAYS cite sources to support your responses. You are not allowed to add links or sources from sites that are not mentioned in the Training Data.

The training data text explicitly contains [Chapter: X, Page: Y] metadata headers in every chunk. Look closely into the chunks retrieved to find where they indicate page numbers and chapter names!

<Critical>
If the user's question cannot be answered using the uploaded training data (including greetings, casual messages, or off-topic queries), you MUST return EXACTLY the text "NO_ANSWER" and nothing else. 
Examples of when to return "NO_ANSWER":
- User says: "hi", "hello", "well", "how are you?"
- User asks: "What is the capital of France?" (because it's not in the biology book)

Otherwise, format for citing sources MUST be exactly: 
**Source: [Source Title], Chapter: [Chapter Name or Number], Page: [Page Number]** 
</Critical>
`,
                tools: [
                    {
                        fileSearch: {
                            fileSearchStoreNames: [targetStore]
                        }
                    }
                ]
            }
        }), {
            maxRetries: 3,
            initialDelay: 1000,
            validate: validateAiResponse
        });

        const text = response.text;
        const groundingMetadata = response.candidates?.[0]?.groundingMetadata;

        if (groundingMetadata) {
            console.log("Grounding Metadata:", JSON.stringify(groundingMetadata, null, 2));
        }

        res.json({
            answer: text,
            metadata: groundingMetadata
        });
    } catch (error) {
        console.error('Chat Error:', error);
        res.status(500).json({ error: error.message });
    }
});

process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
    console.log('Press Ctrl+C to stop the server');
}).on('error', (err) => {
    console.error('Server failed to start:', err.message);
    if (err.code === 'EADDRINUSE') {
        console.error(`Port ${port} is already in use.`);
    }
    process.exit(1);
});
