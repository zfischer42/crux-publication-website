import { collection, doc, getDoc, getDocs, increment, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import type { Content, Category, ArticlePreview, Article } from "./article.types";
import { db, storage } from "./firebase.client";
import { getDownloadURL, ref } from "firebase/storage";
import { getAuthorIdByName, getAuthorInfo, preloadAuthors } from "./authors";

/**
 * Safely convert Firebase Timestamp or Date to JavaScript Date
 */
function safeToDate(dateValue: any): Date {
    if (!dateValue) {
        return new Date(); // Return current date as fallback
    }
    
    // If it's already a Date object, return it
    if (dateValue instanceof Date) {
        return dateValue;
    }
    
    // If it has a toDate method (Firebase Timestamp), use it
    if (typeof dateValue.toDate === 'function') {
        return dateValue.toDate();
    }
    
    // If it's a string, try to parse it
    if (typeof dateValue === 'string') {
        const parsed = new Date(dateValue);
        return isNaN(parsed.getTime()) ? new Date() : parsed;
    }
    
    // If it's a number (timestamp), convert it
    if (typeof dateValue === 'number') {
        return new Date(dateValue);
    }
    
    // Fallback to current date
    return new Date();
}

export interface AuthorOption {
    id: string,
    name: string,
    userType: string, // 'board' | 'general member' | 'past member'
}

/**
 * Get every author in the 'members' collection, sorted by name.
 * Authors without a status are treated as general members (same default as the authors editor).
 */
export async function getAllAuthors(): Promise<AuthorOption[]> {
    try {
        const authorsSnap = await getDocs(collection(db, 'members'));
        return authorsSnap.docs
            .map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    name: data.name || doc.id,
                    userType: data.userType ?? 'general member',
                };
            })
            .sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
        console.error('Error fetching authors:', error);
        return [];
    }
}

/**
 * The article's author IDs. Older articles without any fall back to their author string (potentially
 * containing multiple collaborators separated by ',', '&', or 'and').
 */
export async function resolveAuthors(existingAuthors: string[] = [], authorString: string = ''): Promise<string[]> {
    const resolvedIds: string[] = [];
    const seen = new Set<string>();

    const addId = (id: string | null) => {
        if (!id) return;
        const key = id.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            resolvedIds.push(id);
        }
    };

    if (Array.isArray(existingAuthors)) {
        for (const id of existingAuthors) {
            if (typeof id === 'string' && id.trim()) {
                addId(id.trim());
            }
        }
    }

    // A member can change their name, so the names saved with the article may be out of date
    if (resolvedIds.length > 0) return resolvedIds;

    if (authorString && typeof authorString === 'string') {
        const trimmedFull = authorString.trim();
        if (trimmedFull && trimmedFull.toLowerCase() !== 'unknown') {
            // First try matching the full string in case it's a single author in Firestore
            const fullMatchId = await getAuthorIdByName(trimmedFull);
            if (fullMatchId) {
                addId(fullMatchId);
            } else {
                // Split by comma, ampersand, or the word "and"
                const parts = trimmedFull
                    .split(/\s*(?:,|&|\band\b)\s*/i)
                    .map(part => part.trim())
                    .filter(Boolean);

                for (const part of parts) {
                    const partId = await getAuthorIdByName(part);
                    // Use the Firestore author ID if found, or fallback to the parsed name so AuthorTag still renders
                    addId(partId || part);
                }
            }
        }
    }

    return resolvedIds;
}

/** Resolve an article's author IDs, plus the names and headshots to display for them. */
async function loadAuthors(existingAuthors?: string[], authorString?: string) {
    const authors = await resolveAuthors(existingAuthors, authorString);
    return { authors, authorInfo: await getAuthorInfo(authors) };
}

export async function getArticles(category : Category) {    
    preloadAuthors();
    try {
        let articles: ArticlePreview[] = [];

        let q;
        if (category == 'All') {
            q = query(collection(db, 'article-preview'));
        } else {
            q = query(
                collection(db, 'article-preview'),
                where('categories', 'array-contains', category),
            );
        }
            
        const querySnapshot = await getDocs(q);
        articles = await Promise.all (querySnapshot.docs.map(async (doc) => {
            try {
                const docData = doc.data()

                // Handle legacy author field - resolve single or comma-separated collaborators
                const [image, { authors, authorInfo }] = await Promise.all([
                    getImage(docData.image as Content),
                    loadAuthors(docData.authors, docData.author),
                ]);

                const article = {
                    slug        : docData.slug || '',
                    title       : docData.title || '',
                    author      : docData.author || '',
                    authors     : authors,
                    authorInfo  : authorInfo,
                    date        : safeToDate(docData.date),
                    categories  : docData.categories || [],
                    description : docData.description || '',
                    image       : image,
                    views       : typeof docData.views === 'number' ? docData.views : 0,
                };
                
                return article;
            } catch (error) {
                console.error('Error processing article:', doc.id, error);
                // Return a fallback article to prevent the entire function from failing
                return {
                    slug: doc.id || 'unknown',
                    title: 'Error loading article',
                    author: 'Unknown',
                    authors: [],
                    date: new Date(),
                    categories: [],
                    description: 'There was an error loading this article.',
                    image: { type: 'image', src: '', fileName: '' }
                };
            }
        }));
        

        // Sort articles by date in descending order after fetching
        articles.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        
        return articles;
    } catch (error) {
        console.error('Error fetching articles:', error);
        return []; // Return empty array on error
    }
}

// Get all articles with content for admin editing
export async function getAllArticlesWithContent() {
    preloadAuthors();
    try {
        const contentCollection = collection(db, 'article-content');
        const querySnapshot = await getDocs(contentCollection);
        
        const articles = await Promise.all(querySnapshot.docs.map(async (doc) => {
            try {
                const docData = doc.data();
                
                // Load main image
                const mainImage: Content = await getImage(docData.preview?.image as Content);
                
                // Handle legacy author field
                const authors = await resolveAuthors(docData.preview?.authors, docData.preview?.author);
                
                const preview = {
                    slug: docData.preview?.slug || doc.id || '',
                    title: docData.preview?.title || 'Untitled',
                    author: docData.preview?.author || 'Unknown',
                    authors: authors,
                    date: safeToDate(docData.preview?.date),
                    categories: docData.preview?.categories || [],
                    description: docData.preview?.description || '',
                    image: mainImage,
                    views: typeof docData.preview?.views === 'number' ? docData.preview.views : (typeof docData.views === 'number' ? docData.views : 0),
                };
                
                // Load all content images
                const content = await Promise.all((docData.content || []).map(async (segment: Content) => {
                    if (segment.type === 'image') {
                        return await getImage(segment);
                    }
                    return segment;
                }));
                
                return {
                    ...preview,
                    content: content
                };
            } catch (error) {
                console.error('Error processing article with content:', doc.id, error);
                // Return a fallback article
                return {
                    slug: doc.id || 'unknown',
                    title: 'Error loading article',
                    author: 'Unknown',
                    authors: [],
                    date: new Date(),
                    categories: [],
                    description: 'There was an error loading this article.',
                    image: { type: 'image', src: '', fileName: '' },
                    content: []
                };
            }
        }));
        
        // Sort by date descending
        articles.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        
        return articles;
    } catch (error) {
        console.error('Error fetching articles with content:', error);
        return []; // Return empty array on error
    }
}

export async function getImage(image : Content) : Promise<Content> {
    if (!image.fileName) {
        console.warn('Image has no fileName:', image);
        return image;
    }
    
    const imageRef = ref(storage, `files/${image.fileName}`); // Path to your image in Firebase Storage
    try {
        image.src = await getDownloadURL(imageRef); // Generate the image download URL
    } catch (error) {
        console.error('Error fetching image:', image.fileName, error);
        // Set a placeholder or empty src instead of leaving it undefined
        image.src = '';
    }

    return image
}


// Load selected article and populate the images
export async function loadArticle(slug : string){
    preloadAuthors();
    const docRef = doc(db, 'article-content', slug);
    const docSnap = await getDoc(docRef);

    let articleContent : Article;

    if (docSnap.exists()) {
        const docData = docSnap.data()

        // Load main image
        // Handle legacy author field for individual article loading
        const [mainImage, { authors, authorInfo }] = await Promise.all([
            getImage(docData.preview.image as Content),
            loadAuthors(docData.preview.authors, docData.preview.author),
        ]);

        const preview = {
            slug        : docData.preview.slug,
            title       : docData.preview.title,
            author      : docData.preview.author,
            authors     : authors,
            authorInfo  : authorInfo,
            date        : safeToDate(docData.preview.date), // Safely convert Firebase Timestamp or Date
            categories  : docData.preview.categories,
            description : docData.preview.description,
            image       : mainImage,
            views       : typeof docData.preview.views === 'number' ? docData.preview.views : (typeof docData.views === 'number' ? docData.views : 0),
        };

        articleContent = { 
            preview     : preview,
            content     : docData.content
        };


        // Load all images
        articleContent.content = await Promise.all(articleContent.content.map(async (segment: Content) => {
            if (segment.type === 'image') {
                segment = await getImage(segment);
            }
            return segment;
        }));
        
        // console.log('Article:' , articleContent);
    } else {
        console.error('No such document!');
        return null;
    }

    return articleContent;
}

/** The names shown on an article. Falls back to the names saved with it. */
export function authorNames(article: Pick<ArticlePreview, 'author' | 'authorInfo'>): string {
	return article.authorInfo?.map((info) => info.name).join(', ') || article.author || '';
}

export async function searchArticles(search: string, category: Category, sortBy: string) {
	preloadAuthors();
	let articles: ArticlePreview[] = [];

	let q;
	if (category === 'All') {
		q = query(collection(db, 'article-preview'));
	} else {
		q = query(
			collection(db, 'article-preview'),
			where('categories', 'array-contains', category)
		);
	}

	const querySnapshot = await getDocs(q);
	const lowerSearch = search.toLowerCase().trim();

	articles = await Promise.all(
		querySnapshot.docs.map(async (doc) => {
			const docData = doc.data();

			// Handle legacy author field for search results
			const [image, { authors, authorInfo }] = await Promise.all([
				getImage(docData.image as Content),
				loadAuthors(docData.authors, docData.author),
			]);

			const article = {
				slug: docData.slug,
				title: docData.title,
				author: docData.author,
				authors: authors,
				authorInfo: authorInfo,
				date: safeToDate(docData.date),
				categories: docData.categories,
				description: docData.description,
				image: image,
				views: typeof docData.views === 'number' ? docData.views : 0
			};

			return article;
		})
	);

	// 🔍 Filter by search string
	if (search) {
		// First, try to find if this is an author search by looking up the author ID
		const searchAuthorId = await getAuthorIdByName(search);
		
		articles = articles.filter(
			(article) => {
				// Check if it's a title or description match
				const titleMatch = (article.title || '').toLowerCase().includes(lowerSearch);
				const descriptionMatch = (article.description || '').toLowerCase().includes(lowerSearch);
				
				// Check if it's an author match (either legacy author field or authors array)
				const legacyAuthorMatch = authorNames(article).toLowerCase().includes(lowerSearch);
				const authorIdMatch = Boolean(
					article.authors && (
						(searchAuthorId && article.authors.includes(searchAuthorId)) ||
						article.authors.some(a => a.toLowerCase().includes(lowerSearch))
					)
				);
				
				return titleMatch || descriptionMatch || legacyAuthorMatch || authorIdMatch;
			}
		);
	}

	// 📅 Sort by date
    switch (sortBy) {
        case 'date':
            articles.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            break;
        case 'author':
            articles.sort((a, b) => authorNames(a).localeCompare(authorNames(b)));
            break;
        case 'a-z':
            articles.sort((a, b) => a.title.localeCompare(b.title));
            break;
        case 'views':
            articles.sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
            break;
        default:
            break;
    }
    console.log(articles);
    
	return articles;
}

/**
 * Atomically increment the view count for an article in both article-preview and article-content
 */
export async function incrementArticleViews(slug: string): Promise<void> {
    if (!slug) return;
    try {
        const previewRef = doc(db, 'article-preview', slug);
        const contentRef = doc(db, 'article-content', slug);

        await Promise.all([
            setDoc(previewRef, { views: increment(1) }, { merge: true }),
            setDoc(contentRef, { preview: { views: increment(1) } }, { merge: true })
        ]);
    } catch (error) {
        console.error('Error incrementing article views:', error);
    }
}

/**
 * Save a newsletter signup. The email is the document ID, so signing up twice keeps one entry.
 */
export async function addNewsletterSignup(email: string): Promise<void> {
    const normalized = email.trim().toLowerCase();
    // "/" is legal in an email address but not in a Firestore document ID
    const id = normalized.replaceAll('/', '%2F');
    await setDoc(doc(db, 'newsletter-signups', id), {
        email: normalized,
        signedUpAt: serverTimestamp()
    });
}

// Copy all articles from articles to article-preview and article-content
// export async function copyArticles(){
//     const sourceCollection = collection(db, 'articles');
//     const previewCollection = collection(db, 'article-preview');
//     const contentCollection = collection(db, 'article-content');

//     try {
//         const snapshot = await getDocs(sourceCollection);

//         if (snapshot.empty) {
//             console.log('No documents found in the source collection.');
//             return;
//         }

//         for (const docSnap of snapshot.docs) {
//             const docData = docSnap.data();
//             const docId = docSnap.id;

//             // const newArticleRef = doc(contentCollection);
//             // const newArticleId = newArticleRef.id;

//             const articlePreview : ArticlePreview = { 
//                 slug        : docData.slug,
//                 title       : docData.title,
//                 author      : docData.author,
//                 date        : docData.date,
//                 categories  : docData.categories,
//                 description : docData.description,
//                 image       : docData.image,
//             };

//             const articleContent : Article = { 
//                 preview    : articlePreview,
//                 content    : docSnap.data()?.content,
//             };


//             // Copy to previewCollection
//             await setDoc(doc(previewCollection, docId), articlePreview);
//             console.log(`Document ${docId} copied to article-preview successfully.`);

//             // Copy to contentCollection
//             await setDoc(doc(contentCollection, docId), articleContent);
//             console.log(`Document ${docId} copied to article-content successfully.`);
//         }
//     } catch (error) {
//         console.error('Error copying documents:', error);
//     }
// }


export async function copyPreviews(){
    const previewCollection = collection(db, 'article-preview');
    const contentCollection = collection(db, 'article-content');

    try {
        const snapshot = await getDocs(contentCollection);

        if (snapshot.empty) {
            console.log('No documents found in the source collection.');
            return;
        }

        for (const docSnap of snapshot.docs) {
            const docData = docSnap.data();
            const docId = docSnap.id;

            const previewDoc = await getDoc(doc(previewCollection, docId))
            const previewData = previewDoc.data();


            // const newArticleRef = doc(contentCollection);
            // const newArticleId = newArticleRef.id;

            const articlePreview : ArticlePreview = { 
                slug        : previewData?.slug,
                title       : previewData?.title,
                author      : previewData?.author,
                date        : previewData?.date,
                categories  : previewData?.categories,
                description : previewData?.description,
                image       : previewData?.image,
            };

            const articleContent : Article = { 
                preview    : articlePreview,
                content    : docData?.content,
            };

            // Copy to previewCollection
            // await setDoc(doc(previewCollection, docId), articlePreview);
            // console.log(`Document ${docId} copied to article-preview successfully.`);

            // Copy to contentCollection
            await setDoc(doc(contentCollection, docId), articleContent);
            console.log(`Document ${docId} copied to article-content successfully.`);
        }
    } catch (error) {
        console.error('Error copying documents:', error);
    }
}
