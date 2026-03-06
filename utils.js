/**
 * Executes an asynchronous function with retry logic specifically designed for 
 * Gemini API 530 (Service Unavailable) errors.
 * 
 * @param {Function} fn - The asynchronous function to execute.
 * @param {Object} options - Retry options.
 * @param {number} options.maxRetries - Maximum number of retry attempts.
 * @param {number} options.initialDelay - Initial delay between retries in milliseconds.
 * @returns {Promise<any>} The result of the function call.
 */
async function withRetry(fn, options = { maxRetries: 3, initialDelay: 1000, validate: null }) {
    let lastError;
    const { maxRetries, initialDelay, validate } = options;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            const result = await fn();

            if (validate) {
                const isValid = await validate(result);
                if (!isValid) {
                    console.log(`Validation failed for result. (Attempt ${attempt + 1}/${maxRetries + 1})`);
                    if (attempt < maxRetries) {
                        const delay = initialDelay * Math.pow(2, attempt);
                        console.log(`Retrying due to validation failure in ${delay}ms...`);
                        await new Promise(resolve => setTimeout(resolve, delay));
                        continue;
                    } else {
                        throw new Error("Maximum retries reached with invalid content.");
                    }
                }
            }

            return result;
        } catch (error) {
            lastError = error;

            // Check if error is 503 Service Unavailable or has specific high demand message
            const is503 = error.status === 503 || (error.error && error.error.code === 503);
            const isHighDemand = error.message && error.message.includes("model is currently experiencing high demand");

            if (is503 || isHighDemand) {
                if (attempt < maxRetries) {
                    const delay = initialDelay * Math.pow(2, attempt);
                    console.log(`Gemini API 503/High Demand error. Retrying in ${delay}ms... (Attempt ${attempt + 1}/${maxRetries + 1})`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    continue;
                }
            }

            throw error;
        }
    }
    throw lastError;
}

module.exports = {
    withRetry
};
