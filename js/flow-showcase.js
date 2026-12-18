// Dedicated Flow AI showcase page. Keeps the product explanation separate from the live chat.
export function renderFlowShowcaseHTML() {
  return `
    <div class="flow-showcase-page">
      <div class="flow-showcase-glow flow-showcase-glow-a" aria-hidden="true"></div>
      <div class="flow-showcase-glow flow-showcase-glow-b" aria-hidden="true"></div>
      <div class="flow-showcase-shell">
        <header class="flow-showcase-top">
          <button type="button" class="flow-showcase-back" data-flow-showcase-back>
            <i class="fa-solid fa-arrow-left" aria-hidden="true"></i><span>Back</span>
          </button>
          <div class="flow-showcase-brand" aria-label="Flow AI by SP-Flow">
            <span class="flow-showcase-brand-mark"><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i></span>
            <span>flow<span class="flow-showcase-brand-ai"> AI</span></span>
          </div>
          <span class="flow-showcase-top-note"><i aria-hidden="true"></i> Your creative AI space</span>
        </header>

        <main>
          <section class="flow-showcase-hero">
            <div class="flow-showcase-hero-copy">
              <p class="flow-showcase-kicker"><span></span> SP-FLOW INTELLIGENCE</p>
              <h1>Think it through.<br><em>Then make it real.</em></h1>
              <p class="flow-showcase-intro">Flow is SP-Flow's conversational AI for research, reasoning, writing, coding and working with your creative workspace. Start with a question, a rough idea or a task you're stuck on. Flow helps you find clarity and move toward a useful next step.</p>
              <div class="flow-showcase-actions">
                <button type="button" class="flow-showcase-primary" data-flow-showcase-chat>
                  <span>Have a chat</span><i class="fa-solid fa-arrow-up-right" aria-hidden="true"></i>
                </button>
                <button type="button" class="flow-showcase-secondary" data-flow-showcase-scroll>
                  <span>See how it works</span><i class="fa-solid fa-arrow-down" aria-hidden="true"></i>
                </button>
              </div>
              <div class="flow-showcase-proof">
                <span><i class="fa-solid fa-globe" aria-hidden="true"></i> Live research</span>
                <span><i class="fa-solid fa-brain" aria-hidden="true"></i> Deeper thinking</span>
                <span><i class="fa-solid fa-layer-group" aria-hidden="true"></i> SP-Flow context</span>
              </div>
            </div>

            <div class="flow-showcase-visual" aria-label="Illustrative Flow conversation preview">
              <div class="flow-showcase-visual-orbit flow-showcase-orbit-one"></div>
              <div class="flow-showcase-visual-orbit flow-showcase-orbit-two"></div>
              <div class="flow-showcase-chat-preview">
                <div class="flow-showcase-preview-head">
                  <div class="flow-showcase-preview-avatar"><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i></div>
                  <div><strong>Flow</strong><small>Idea to action</small></div>
                  <span class="flow-showcase-live-dot">READY</span>
                </div>
                <div class="flow-showcase-preview-body">
                  <span class="flow-showcase-preview-label">YOUR PROMPT</span>
                  <div class="flow-showcase-prompt">I have an idea for an app. Help me figure out where to start.</div>
                  <div class="flow-showcase-response-mark"><span></span><span></span><span></span></div>
                  <span class="flow-showcase-preview-label">A USEFUL NEXT STEP</span>
                  <div class="flow-showcase-answer">
                    <strong>Let's give the idea a shape.</strong>
                    <p>We can define the goal, explore useful references, choose a practical approach and turn the work into clear steps.</p>
                  </div>
                </div>
                <div class="flow-showcase-preview-footer">
                  <span><i class="fa-solid fa-sparkles" aria-hidden="true"></i> Think · Research · Build</span>
                  <span>Illustrative preview</span>
                </div>
              </div>
              <div class="flow-showcase-float-tag flow-showcase-float-top"><i class="fa-solid fa-lightbulb" aria-hidden="true"></i> Ideas, organised</div>
              <div class="flow-showcase-float-tag flow-showcase-float-bottom"><i class="fa-solid fa-code" aria-hidden="true"></i> From plan to code</div>
            </div>
          </section>

          <section class="flow-showcase-section flow-showcase-capabilities">
            <div class="flow-showcase-section-heading">
              <p class="flow-showcase-kicker"><span></span> WHAT FLOW CAN HELP WITH</p>
              <h2>One assistant.<br><em>Different ways to work.</em></h2>
              <p>Bring the task. Choose the context. Flow adapts its approach to what you are trying to get done.</p>
            </div>
            <div class="flow-showcase-capability-grid">
              <article class="flow-showcase-capability">
                <span class="flow-showcase-icon"><i class="fa-solid fa-globe" aria-hidden="true"></i></span>
                <h3>Research and verify</h3>
                <p>Use Web mode to look up current information, explore a subject, compare options and ground research answers in sources.</p>
                <small>WEB RESEARCH</small>
              </article>
              <article class="flow-showcase-capability">
                <span class="flow-showcase-icon"><i class="fa-solid fa-code" aria-hidden="true"></i></span>
                <h3>Plan, write and build</h3>
                <p>Shape rough ideas into clear plans, explain difficult concepts, draft content, write code and work through debugging problems.</p>
                <small>IDEAS TO IMPLEMENTATION</small>
              </article>
              <article class="flow-showcase-capability">
                <span class="flow-showcase-icon"><i class="fa-solid fa-layer-group" aria-hidden="true"></i></span>
                <h3>Understand your SP-Flow space</h3>
                <p>With Work with in-app enabled, Flow can use your current page, available tools, project details and relevant file information as context.</p>
                <small>APP-AWARE HELP</small>
              </article>
              <article class="flow-showcase-capability">
                <span class="flow-showcase-icon"><i class="fa-solid fa-paperclip" aria-hidden="true"></i></span>
                <h3>Bring your context</h3>
                <p>Use supported file attachments and connect up to three previous conversations when you want Flow to build on material you already have.</p>
                <small>FILES AND CHAT HISTORY</small>
              </article>
            </div>
          </section>

          <section class="flow-showcase-section flow-showcase-how" id="flow-showcase-how">
            <div class="flow-showcase-section-heading">
              <p class="flow-showcase-kicker"><span></span> HOW TO USE IT</p>
              <h2>Start naturally.<br><em>Refine as you go.</em></h2>
              <p>You do not need special commands. Explain what you want in your own words, then guide the conversation toward the result.</p>
            </div>
            <div class="flow-showcase-steps">
              <article class="flow-showcase-step">
                <span>01</span><div><h3>Describe the outcome</h3><p>Tell Flow what you want to understand, create or solve. Include your goal and any limits that matter.</p></div>
              </article>
              <article class="flow-showcase-step">
                <span>02</span><div><h3>Choose the right modes</h3><p>Turn on Web, Work with in-app, DeepThink, Flow State or Innovate when they fit the task. You can combine modes.</p></div>
              </article>
              <article class="flow-showcase-step">
                <span>03</span><div><h3>Add useful context</h3><p>Attach a supported file, connect an earlier chat or enable app context so the answer is based on the material that matters.</p></div>
              </article>
              <article class="flow-showcase-step">
                <span>04</span><div><h3>Keep the conversation moving</h3><p>Ask follow-up questions, request alternatives, check sources or refine the result. Confirm any in-app action before it is carried out.</p></div>
              </article>
            </div>
          </section>

          <section class="flow-showcase-modes">
            <div class="flow-showcase-modes-heading">
              <p class="flow-showcase-kicker"><span></span> YOUR WORKING MODES</p>
              <h2>Give Flow the right <em>kind of focus.</em></h2>
              <p>These controls sit above the chat prompt. Switch them on or off to match the job in front of you.</p>
            </div>
            <div class="flow-showcase-mode-list">
              <article><span class="flow-showcase-mode-icon"><i class="fa-solid fa-globe" aria-hidden="true"></i></span><div><b>Web</b><p>Use live web sources for current facts, research and comparisons.</p></div></article>
              <article><span class="flow-showcase-mode-icon"><i class="fa-solid fa-layer-group" aria-hidden="true"></i></span><div><b>Work with in-app</b><p>Give Flow context from your current SP-Flow page, projects, tools and relevant file details.</p></div></article>
              <article><span class="flow-showcase-mode-icon"><i class="fa-solid fa-brain" aria-hidden="true"></i></span><div><b>DeepThink</b><p>Use more deliberate analysis for complex reasoning, coding and planning.</p></div></article>
              <article><span class="flow-showcase-mode-icon"><i class="fa-solid fa-sliders" aria-hidden="true"></i></span><div><b>Flow State</b><p>Keep your stated priorities, constraints and available resources in focus.</p></div></article>
              <article><span class="flow-showcase-mode-icon"><i class="fa-solid fa-lightbulb" aria-hidden="true"></i></span><div><b>Innovate</b><p>Explore fresh directions, unconventional options and practical new ideas.</p></div></article>
            </div>
          </section>

          <section class="flow-showcase-access">
            <div class="flow-showcase-access-icon"><i class="fa-solid fa-shield-halved" aria-hidden="true"></i></div>
            <div>
              <p class="flow-showcase-kicker"><span></span> FULL FLOW ACCESS</p>
              <h2>More context. More capability.</h2>
              <p>Sign in or create a member account through <strong>Profile → Full Flow AI access</strong> to unlock the full cloud model, live research and file-aware analysis. The local profile remains available, but its guidance is not the full cloud AI experience.</p>
            </div>
          </section>

          <section class="flow-showcase-final">
            <div class="flow-showcase-final-orb" aria-hidden="true"></div>
            <p class="flow-showcase-kicker"><span></span> YOUR NEXT IDEA STARTS HERE</p>
            <h2>What are you thinking about?</h2>
            <p>Bring a question, a challenge or something you want to make. Start a conversation with Flow.</p>
            <button type="button" class="flow-showcase-primary flow-showcase-final-button" data-flow-showcase-chat>
              <span>Have a chat</span><i class="fa-solid fa-arrow-up-right" aria-hidden="true"></i>
            </button>
          </section>
        </main>
        <footer class="flow-showcase-footer"><span>SP-FLOW</span><span>Flow AI · A space to think, research and create.</span></footer>
      </div>
    </div>`;
}

export const flowShowcaseRoute = {
  parentTab: "dev",
  cacheable: false,
  render: () => renderFlowShowcaseHTML(),
  mount: (page, { navigate, back }) => {
    page.querySelector("[data-flow-showcase-back]")?.addEventListener("click", () => back());
    page.querySelectorAll("[data-flow-showcase-chat]").forEach((button) => {
      button.addEventListener("click", () => navigate("dev/shawn-chat", {}, { triggerEl: button }));
    });
    page.querySelector("[data-flow-showcase-scroll]")?.addEventListener("click", () => {
      page.querySelector("#flow-showcase-how")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  },
};
