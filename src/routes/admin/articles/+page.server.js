import { getAllArticlesWithContent, getAllAuthors } from '$lib/services/firebase.services';

export async function load() {
    // Query Firestore for articles with content, and all members for the author picker
    const [articles, authors] = await Promise.all([getAllArticlesWithContent(), getAllAuthors()]);

    // Pass articles to the frontend
    return {
        articles,
        authors,
    };
}
