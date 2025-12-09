import { type NextRequest, NextResponse } from "next/server"
import { generateText } from "ai"
import { database } from "@/lib/firebase"
import { ref, get } from "firebase/database"

export async function POST(request: NextRequest) {
  try {
    const { message, history, userEmail, isSubscribed } = await request.json()

    if (!message) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 })
    }

    const systemPrompt = `You are a helpful AI assistant for DIMPOZ MOVIES, a premium streaming platform. 

Your role is to help users with:
- Finding and recommending movies, TV shows, and anime
- Understanding subscription plans and pricing
- Navigating the platform features
- Account and login assistance
- Subscription status checks
- Troubleshooting common issues
- Explaining how to use features

Platform features:
- Subscription plans: Daily (UGX 1,000), Weekly (UGX 5,000), Monthly (UGX 15,000)
- Payment methods: MTN Mobile Money, Airtel Money
- Content categories: Movies, TV Shows, Anime, Music, Animation
- User features: Continue Watching, Top Rated, Genres
- Live TV Channels available

Current user status:
- Logged in: ${userEmail ? "Yes" : "No"}
- Subscribed: ${isSubscribed ? "Yes" : "No"}

When users ask about:
1. "latest movies", "new movies", "recent movies" - Show them movie recommendations
2. "login", "sign in", "account" - Direct them to login if not logged in
3. "subscribe", "subscription", "watch this" - Check if subscribed, if not show subscribe button
4. Specific movie titles - Search and show that movie

Be friendly, concise, and actionable. Use the response format to trigger special actions.`

    const lowerMessage = message.toLowerCase()

    if (
      lowerMessage.includes("latest") ||
      lowerMessage.includes("new") ||
      lowerMessage.includes("recent") ||
      lowerMessage.includes("show me") ||
      lowerMessage.includes("recommend")
    ) {
      const movies = await getLatestMovies()
      if (movies.length > 0) {
        return NextResponse.json({
          response: `Here are the latest movies on DIMPOZ MOVIES! Click any poster to ${isSubscribed ? "start watching" : "learn more (subscription required)"}:`,
          component: {
            type: "movies",
            movies: movies,
          },
        })
      }
    }

    if (lowerMessage.includes("tell me about:")) {
      const searchQuery = message.replace(/tell me about:/i, "").trim()
      const movies = await searchMovies(searchQuery)
      if (movies.length > 0) {
        const movie = movies[0]
        return NextResponse.json({
          response: `I found "${movie.title}"! 

★ Rating: ${movie.rating}/10
📅 Year: ${movie.year}
🎭 Category: ${movie.category}

${isSubscribed ? "Click to start watching!" : "Subscribe to watch this movie!"}`,
          component: {
            type: "movies",
            movies: [movie],
          },
        })
      } else {
        return NextResponse.json({
          response: `I couldn't find "${searchQuery}" in our library. Would you like to see our latest movies instead?`,
        })
      }
    }

    if (
      !userEmail &&
      (lowerMessage.includes("login") || lowerMessage.includes("sign in") || lowerMessage.includes("account"))
    ) {
      return NextResponse.json({
        response: `You're not logged in yet! Click the button below to access your account and enjoy unlimited streaming.`,
        component: {
          type: "login",
        },
      })
    }

    if (
      !isSubscribed &&
      (lowerMessage.includes("watch") ||
        lowerMessage.includes("subscribe") ||
        lowerMessage.includes("subscription") ||
        lowerMessage.includes("play"))
    ) {
      return NextResponse.json({
        response: `To watch unlimited movies, TV shows, and anime, you need an active subscription!

Our plans:
🌟 Daily - UGX 1,000
📅 Weekly - UGX 5,000
🎬 Monthly - UGX 15,000

Click below to subscribe now:`,
        component: {
          type: "subscribe",
        },
      })
    }

    try {
      const { text } = await generateText({
        model: "google/gemini-2.5-flash-image",
        prompt: `${systemPrompt}

User message: ${message}

Conversation history:
${history
  ?.slice(-5)
  .map((msg: any) => `${msg.role}: ${msg.content}`)
  .join("\n")}

Provide a helpful, concise response (2-3 sentences max).`,
      })

      return NextResponse.json({ response: text })
    } catch (aiError) {
      console.error("AI Error:", aiError)
      // Fallback to rule-based responses
      return NextResponse.json({ response: await generateFallbackResponse(lowerMessage, isSubscribed, userEmail) })
    }
  } catch (error) {
    console.error("Error in AI chat:", error)
    return NextResponse.json({ error: "Failed to process request" }, { status: 500 })
  }
}

async function getLatestMovies(): Promise<any[]> {
  try {
    const moviesRef = ref(database, "movies")
    const snapshot = await get(moviesRef)
    if (snapshot.exists()) {
      const data = snapshot.val()
      const movies = Object.entries(data)
        .map(([id, value]: any) => ({
          id,
          type: "movie",
          ...value,
        }))
        .sort((a: any, b: any) => {
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0
          return dateB - dateA
        })
        .slice(0, 6)
      return movies
    }
    return []
  } catch (error) {
    console.error("Error fetching movies:", error)
    return []
  }
}

async function searchMovies(query: string): Promise<any[]> {
  try {
    const moviesRef = ref(database, "movies")
    const snapshot = await get(moviesRef)
    if (snapshot.exists()) {
      const data = snapshot.val()
      const movies = Object.entries(data)
        .map(([id, value]: any) => ({
          id,
          type: "movie",
          ...value,
        }))
        .filter(
          (movie: any) =>
            movie.title.toLowerCase().includes(query.toLowerCase()) ||
            movie.category?.toLowerCase().includes(query.toLowerCase()),
        )
        .slice(0, 6)
      return movies
    }
    return []
  } catch (error) {
    console.error("Error searching movies:", error)
    return []
  }
}

async function generateFallbackResponse(
  message: string,
  isSubscribed: boolean,
  userEmail: string | undefined,
): Promise<string> {
  if (message.includes("subscription") || message.includes("price") || message.includes("plan")) {
    return `DIMPOZ MOVIES offers three subscription plans:

🌟 Daily Plan - UGX 1,000 (Perfect for a quick movie night!)
📅 Weekly Plan - UGX 5,000 (Great value for regular viewers)
🎬 Monthly Plan - UGX 15,000 (Best deal for unlimited entertainment!)

All plans include unlimited streaming, HD quality, and access to all content!`
  }

  if (message.includes("payment") || message.includes("pay") || message.includes("mtn") || message.includes("airtel")) {
    return `We accept payments through MTN Mobile Money and Airtel Money. Choose your plan, select your payment method, enter your phone number, and approve the payment. Your subscription activates immediately!`
  }

  if (message.includes("how to") || message.includes("use") || message.includes("feature")) {
    return `DIMPOZ MOVIES is easy to use! Browse content by category (Movies, TV Shows, Anime), use the search feature, check out Top Rated content, or continue watching from where you left off. Click any poster to view details and start watching!`
  }

  return `Hello! I'm here to help you with DIMPOZ MOVIES. I can assist you with finding movies, subscription plans, platform features, and more. What would you like to know?`
}
