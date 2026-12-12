// app.js
console.log("App Loaded!");

let installPromptEvent;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPromptEvent = event;
  document.getElementById("install-btn").style.display = "block";
});

document.getElementById("install-btn").addEventListener("click", () => {
  if (installPromptEvent) {
    installPromptEvent.prompt();
    installPromptEvent.userChoice.then((choice) => {
      if (choice.outcome === "accepted") {
        console.log("User installed the app.");
        document.getElementById("install-btn").style.display = "none"; // Hide button after install
      } else {
        console.log("User dismissed the install prompt.");
      }
      installPromptEvent = null;
    });
  }
});
