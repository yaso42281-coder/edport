// Initialize Supabase Client (Replace with your actual Supabase URL and anon/public key)
const SUPABASE_URL = 'https://tpaemrnnwqofeicmwrys.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xXXo_0EbfC7vVhAtOQKEig_KlIXOxYp';

const { createClient } = supabase;
const _supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

document.addEventListener('DOMContentLoaded', () => {
    const CREDENTIALS = {
        teacher: { user: 'teach', pass: 'RE21SDF' }
    };

    if (!localStorage.getItem('edu_videos')) localStorage.setItem('edu_videos', JSON.stringify([]));
    if (!localStorage.getItem('edu_tests')) localStorage.setItem('edu_tests', JSON.stringify([]));
    if (!localStorage.getItem('edu_students')) localStorage.setItem('edu_students', JSON.stringify([{ user: 's5udent', pass: 'REw12saef' }]));
    if (!localStorage.getItem('edu_results')) localStorage.setItem('edu_results', JSON.stringify([]));
    if (!localStorage.getItem('edu_chats')) localStorage.setItem('edu_chats', JSON.stringify([]));

    let currentUserRole = null;
    let currentUsername = null;
    let activeExamData = null;
    let tabSwitchViolations = 0;
    let examVisibilityHandler = null;
    let examContextHandler = null;
    let examCopyHandler = null;
    let chatPollingInterval = null;

    function animateTabTransition(tabElement) {
        tabElement.style.opacity = '0';
        tabElement.style.transform = 'translateY(10px) scale(0.99)';
        tabElement.style.display = 'block';
        
        let start = null;
        function step(timestamp) {
            if (!start) start = timestamp;
            let progress = timestamp - start;
            let factor = Math.min(progress / 250, 1);
            let easeFactor = 1 - Math.pow(1 - factor, 3);
            
            tabElement.style.opacity = easeFactor;
            tabElement.style.transform = `translateY(${10 * (1 - easeFactor)}px) scale(${0.99 + (0.01 * easeFactor)})`;
            
            if (factor < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }

    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', function(e) {
            e.preventDefault();
            const role = document.getElementById('role-select').value;
            const enteredUser = document.getElementById('username').value.trim();
            const enteredPass = document.getElementById('password').value.trim();
            const errorDiv = document.getElementById('error-message');

            let isValid = false;
            let matchedUsername = '';

            if (role === 'teacher') {
                // Username is case-insensitive, Password is case-sensitive
                if (enteredUser.toLowerCase() === CREDENTIALS.teacher.user.toLowerCase() && enteredPass === CREDENTIALS.teacher.pass) {
                    isValid = true;
                    matchedUsername = CREDENTIALS.teacher.user;
                }
            } else if (role === 'student') {
                const students = JSON.parse(localStorage.getItem('edu_students')) || [];
                // Username is case-insensitive, Password is case-sensitive
                const foundStudent = students.find(s => s.user.toLowerCase() === enteredUser.toLowerCase() && s.pass === enteredPass);
                if (foundStudent) {
                    isValid = true;
                    matchedUsername = foundStudent.user;
                }
            }

            if (isValid) {
                // Instantly apply state to prevent rendering glitch
                currentUserRole = role;
                currentUsername = matchedUsername;
                document.getElementById('current-user-display').textContent = `${matchedUsername} (${role})`;

                const authContainer = document.getElementById('auth-container');
                const dashboard = document.getElementById('dashboard');

                authContainer.style.display = 'none';
                dashboard.style.display = 'flex';
                dashboard.style.opacity = '0';
                
                setTimeout(() => {
                    dashboard.style.transition = 'opacity 0.3s ease';
                    dashboard.style.opacity = '1';
                }, 20);
                
                if (role === 'teacher') {
                    document.getElementById('teacher-video-panel').style.display = 'block';
                    document.getElementById('teacher-test-panel').style.display = 'block';
                    document.getElementById('nav-students-btn').style.display = 'inline-block';
                    document.getElementById('nav-myresults-btn').style.display = 'none';
                    resetTestBuilder();
                } else {
                    document.getElementById('teacher-video-panel').style.display = 'none';
                    document.getElementById('teacher-test-panel').style.display = 'none';
                    document.getElementById('nav-students-btn').style.display = 'none';
                    document.getElementById('nav-myresults-btn').style.display = 'inline-block';
                }

                loadContent();
                startChatPolling();
                if (typeof lucide !== 'undefined') lucide.createIcons();
            } else {
                errorDiv.textContent = 'Invalid username or password!';
            }
        });
    }

    window.logout = function() {
        if (chatPollingInterval) clearInterval(chatPollingInterval);
        currentUserRole = null;
        currentUsername = null;
        document.getElementById('username').value = '';
        document.getElementById('password').value = '';
        document.getElementById('error-message').textContent = '';
        
        const dashboard = document.getElementById('dashboard');
        const authContainer = document.getElementById('auth-container');
        
        dashboard.style.display = 'none';
        authContainer.style.display = 'flex';
        authContainer.style.opacity = '0';
        setTimeout(() => {
            authContainer.style.opacity = '1';
        }, 20);
    };

    window.switchTab = function(tabName, evt) {
        document.querySelectorAll('.tab-content').forEach(el => {
            el.classList.remove('active');
            el.style.display = 'none';
        });
        document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));

        let targetTab = null;
        if (tabName === 'videos') targetTab = document.getElementById('videos-tab');
        else if (tabName === 'tests') targetTab = document.getElementById('tests-tab');
        else if (tabName === 'community') {
            targetTab = document.getElementById('community-tab');
            loadChatFeed();
            updateChatBadge(0); // Clear unread counter when tab opened
        }
        else if (tabName === 'students') {
            targetTab = document.getElementById('students-tab');
            loadStudentManagement();
            loadStudentResults();
        }
        else if (tabName === 'myresults') {
            targetTab = document.getElementById('myresults-tab');
            loadMyResults();
        }

        if (targetTab) {
            targetTab.classList.add('active');
            animateTabTransition(targetTab);
        }

        if (evt && evt.currentTarget) evt.currentTarget.classList.add('active');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    function loadContent() {
        loadVideos();
        loadTests();
    }

    // --- Video Management ---
    function loadVideos() {
        const videos = JSON.parse(localStorage.getItem('edu_videos')) || [];
        const grid = document.getElementById('videos-grid');
        grid.innerHTML = '';
        
        if (videos.length === 0) {
            grid.innerHTML = '<p style="color: var(--text-muted);">No video lessons available.</p>';
            return;
        }

        videos.forEach((vid, index) => {
            let deleteBtnHtml = currentUserRole === 'teacher' ? `<button class="delete-btn" onclick="deleteVideo(${index})"><i data-lucide="trash-2" class="inline-icon"></i> Remove</button>` : '';
            grid.innerHTML += `
                <div class="content-card animate-fade">
                    <video controls src="${vid.data}"></video>
                    <h4>${vid.title}</h4>
                    ${deleteBtnHtml}
                </div>
            `;
        });
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    window.addVideo = function() {
        const title = document.getElementById('vid-title').value.trim();
        const fileInput = document.getElementById('vid-file');
        
        if (!title || fileInput.files.length === 0) return alert('Please enter a title and select an MP4 file.');

        const file = fileInput.files[0];
        const reader = new FileReader();

        reader.onload = function(event) {
            const videos = JSON.parse(localStorage.getItem('edu_videos')) || [];
            videos.push({ title, data: event.target.result });
            localStorage.setItem('edu_videos', JSON.stringify(videos));

            document.getElementById('vid-title').value = '';
            fileInput.value = '';
            loadVideos();
        };
        reader.readAsDataURL(file);
    };

    window.deleteVideo = function(index) {
        if (!confirm('Are you sure you want to delete this video?')) return;
        const videos = JSON.parse(localStorage.getItem('edu_videos')) || [];
        videos.splice(index, 1);
        localStorage.setItem('edu_videos', JSON.stringify(videos));
        loadVideos();
    };

    // --- Randomized Exam Model Builder ---
    function resetTestBuilder() {
        const container = document.getElementById('builder-questions-container');
        if (!container) return;
        container.innerHTML = '';
        window.addQuestionField();
    }

    window.addQuestionField = function() {
        const container = document.getElementById('builder-questions-container');
        const div = document.createElement('div');
        div.className = 'form-group question-row animate-fade';
        div.style.borderTop = '1px solid var(--border)';
        div.style.paddingTop = '16px';
        div.style.marginTop = '16px';
        
        div.innerHTML = `
            <label>Question Type</label>
            <select class="q-type" onchange="toggleQuestionOptions(this)" style="margin-bottom: 12px; width: 100%; padding: 10px 14px; background: rgba(15, 23, 42, 0.7); color: var(--text); border: 1px solid var(--border); border-radius: 10px;">
                <option value="text">Text / Written Question</option>
                <option value="choice">Multiple Choice Question</option>
            </select>
            <label>Question Text</label>
            <input type="text" class="q-text" placeholder="Enter question text" style="margin-bottom: 12px;" required>
            
            <div class="choice-options-container" style="display: none; margin-bottom: 12px;">
                <label style="font-size: 0.8rem; color: var(--text-muted);">Options (comma-separated)</label>
                <input type="text" class="q-choices" placeholder="Option 1, Option 2, Option 3" style="margin-bottom: 12px;">
            </div>

            <label style="font-size: 0.8rem; color: var(--text-muted);">Correct Answer</label>
            <input type="text" class="q-answer" placeholder="Exact correct answer" required>
        `;
        container.appendChild(div);
        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.toggleQuestionOptions = function(selectEl) {
        const row = selectEl.closest('.question-row');
        const choiceContainer = row.querySelector('.choice-options-container');
        choiceContainer.style.display = selectEl.value === 'choice' ? 'block' : 'none';
    };

    window.saveTest = function() {
        const title = document.getElementById('test-title').value.trim();
        const poolCount = parseInt(document.getElementById('test-pool-count').value) || 5;
        if (!title) return alert('Please enter an exam title.');

        const qRows = document.querySelectorAll('.question-row');
        if (qRows.length === 0) return alert('Please add at least one question to the pool.');

        let questionPool = [];
        for (let row of qRows) {
            const type = row.querySelector('.q-type').value;
            const qText = row.querySelector('.q-text').value.trim();
            const qAns = row.querySelector('.q-answer').value.trim();
            const choices = row.querySelector('.q-choices').value.trim();

            if (!qText || !qAns) return alert('Please fill out all question texts and answers.');

            let questionObj = { type, question: qText, answer: qAns };
            if (type === 'choice') {
                if (!choices) return alert('Please provide options for multiple choice questions.');
                questionObj.options = choices.split(',').map(opt => opt.trim());
            }
            questionPool.push(questionObj);
        }

        const tests = JSON.parse(localStorage.getItem('edu_tests')) || [];
        tests.push({ title, poolCount: Math.min(poolCount, questionPool.length), questions: questionPool });
        localStorage.setItem('edu_tests', JSON.stringify(tests));

        document.getElementById('test-title').value = '';
        resetTestBuilder();
        loadTests();
        alert('Secure Randomized Exam published successfully!');
    };

    function loadTests() {
        const tests = JSON.parse(localStorage.getItem('edu_tests')) || [];
        const results = JSON.parse(localStorage.getItem('edu_results')) || [];
        const grid = document.getElementById('tests-grid');
        grid.innerHTML = '';

        if (tests.length === 0) {
            grid.innerHTML = '<p style="color: var(--text-muted);">No active exams found.</p>';
            return;
        }

        tests.forEach((test, testIndex) => {
            let alreadyTaken = false;
            if (currentUserRole === 'student') {
                alreadyTaken = results.some(r => r.student === currentUsername && r.testTitle === test.title);
            }

            let actionHtml = '';
            if (currentUserRole === 'student') {
                if (alreadyTaken) {
                    actionHtml = `<p style="color: var(--warning); font-weight: 600; margin-top: 12px; display: flex; align-items: center; gap: 6px;"><i data-lucide="check-check" class="inline-icon"></i> Exam completed and submitted.</p>`;
                } else {
                    actionHtml = `<button class="btn" onclick="startSecureExam(${testIndex})" style="margin-top: 12px;"><i data-lucide="shield" class="inline-icon"></i> Launch Secure Random Model Exam</button>`;
                }
            }

            let deleteTestBtn = currentUserRole === 'teacher' ? `<button class="delete-btn" onclick="deleteTest(${testIndex})" style="margin-top: 16px;"><i data-lucide="trash-2" class="inline-icon"></i> Remove Exam</button>` : '';

            grid.innerHTML += `
                <div class="content-card animate-fade" style="border-left: 4px solid var(--primary);">
                    <h4>${test.title}</h4>
                    <p style="font-size: 0.85rem; color: var(--text-muted); margin: 8px 0;">Model Type: <strong>Dynamic Random Subset</strong> (${test.poolCount} questions assigned per student model)</p>
                    ${actionHtml}
                    ${deleteTestBtn}
                </div>
            `;
        });
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    window.deleteTest = function(index) {
        if (!confirm('Are you sure you want to delete this exam?')) return;
        const tests = JSON.parse(localStorage.getItem('edu_tests')) || [];
        tests.splice(index, 1);
        localStorage.setItem('edu_tests', JSON.stringify(tests));
        loadTests();
    };

    // --- Enhanced Anti-Cheating & Proctoring Suite ---
    window.startSecureExam = function(testIndex) {
        const tests = JSON.parse(localStorage.getItem('edu_tests')) || [];
        const test = tests[testIndex];

        let shuffledPool = [...test.questions].sort(() => 0.5 - Math.random());
        let assignedQuestions = shuffledPool.slice(0, test.poolCount);

        assignedQuestions.forEach(q => {
            if (q.type === 'choice' && q.options) {
                q.shuffledOptions = [...q.options].sort(() => 0.5 - Math.random());
            }
        });

        activeExamData = { testTitle: test.title, questions: assignedQuestions, violations: 0 };
        tabSwitchViolations = 0;

        document.getElementById('exam-modal-title').textContent = `${test.title} (Secure Proctoring Model)`;
        const modalBody = document.getElementById('exam-modal-body');
        
        let html = `<div style="background: rgba(244, 63, 94, 0.1); padding: 14px; border-radius: 12px; margin-bottom: 20px; border: 1px solid rgba(244, 63, 94, 0.3);">
            <p style="font-size: 0.85rem; color: #f87171; font-weight: 600; display: flex; align-items: center; gap: 8px;"><i data-lucide="alert-triangle" class="inline-icon"></i> Strict Anti-Cheat Active: Switching tabs, minimizing, right-clicking, or copying text will be flagged automatically.</p>
        </div>`;

        assignedQuestions.forEach((q, qIndex) => {
            let inputHtml = '';
            if (q.type === 'choice' && q.shuffledOptions) {
                let optionsOptions = `<option value="">Select option</option>`;
                q.shuffledOptions.forEach(opt => optionsOptions += `<option value="${opt}">${opt}</option>`);
                inputHtml = `<select id="exam-q-${qIndex}" style="width: 100%; padding: 12px; border: 1px solid var(--border); border-radius: 10px; background: rgba(15, 23, 42, 0.7); color: var(--text);">${optionsOptions}</select>`;
            } else {
                inputHtml = `<input type="text" id="exam-q-${qIndex}" placeholder="Type your answer here" style="width: 100%; padding: 12px; border: 1px solid var(--border); border-radius: 10px; background: rgba(15, 23, 42, 0.7); color: var(--text);">`;
            }

            html += `
                <div style="margin-bottom: 20px; background: rgba(15, 23, 42, 0.4); padding: 16px; border-radius: 12px; border: 1px solid var(--border);">
                    <p style="font-weight: 600; font-size: 0.95rem; margin-bottom: 8px; user-select: none;">Q${qIndex + 1}: ${q.question}</p>
                    ${inputHtml}
                </div>
            `;
        });

        modalBody.innerHTML = html;
        document.getElementById('exam-modal').style.display = 'flex';
        if (typeof lucide !== 'undefined') lucide.createIcons();

        // 1. Visibility & Focus tracking
        examVisibilityHandler = function() {
            if (document.hidden || document.visibilityState === 'hidden') {
                tabSwitchViolations++;
                activeExamData.violations = tabSwitchViolations;
                alert(`⚠️ PROCTORING ALERT [Violation #${tabSwitchViolations}]: Focus loss or tab switch detected and recorded!`);
            }
        };
        document.addEventListener('visibilitychange', examVisibilityHandler);
        window.addEventListener('blur', examVisibilityHandler);

        // 2. Disable Context Menu (Right Click)
        examContextHandler = function(e) {
            e.preventDefault();
            alert('⚠️ PROCTORING WARNING: Right-click is disabled during active secure exams.');
        };
        document.getElementById('exam-modal').addEventListener('contextmenu', examContextHandler);

        // 3. Disable Copy / Cut / Paste actions
        examCopyHandler = function(e) {
            e.preventDefault();
            alert('⚠️ PROCTORING WARNING: Copying text or questions is strictly prohibited.');
        };
        document.getElementById('exam-modal').addEventListener('copy', examCopyHandler);
        document.getElementById('exam-modal').addEventListener('cut', examCopyHandler);
    };

    window.submitActiveExam = function() {
        if (!activeExamData) return;
        
        // Clean up anti-cheat event listeners
        if (examVisibilityHandler) {
            document.removeEventListener('visibilitychange', examVisibilityHandler);
            window.removeEventListener('blur', examVisibilityHandler);
        }
        if (examContextHandler) {
            document.getElementById('exam-modal').removeEventListener('contextmenu', examContextHandler);
        }
        if (examCopyHandler) {
            document.getElementById('exam-modal').removeEventListener('copy', examCopyHandler);
            document.getElementById('exam-modal').removeEventListener('cut', examCopyHandler);
        }

        let score = 0;
        let studentAnswers = [];

        activeExamData.questions.forEach((q, qIndex) => {
            const el = document.getElementById(`exam-q-${qIndex}`);
            const userAns = el ? el.value.trim() : '';
            const isCorrect = userAns.toLowerCase() === q.answer.toLowerCase();
            if (isCorrect) score++;

            studentAnswers.push({
                question: q.question,
                type: q.type || 'text',
                studentAnswer: userAns,
                correctAnswer: q.answer,
                forcedCorrect: false
            });
        });

        const results = JSON.parse(localStorage.getItem('edu_results')) || [];
        results.push({
            id: 'res_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9),
            student: currentUsername,
            testTitle: activeExamData.testTitle,
            score: score,
            total: activeExamData.questions.length,
            violations: tabSwitchViolations,
            answers: studentAnswers,
            date: new Date().toLocaleDateString()
        });
        localStorage.setItem('edu_results', JSON.stringify(results));

        document.getElementById('exam-modal').style.display = 'none';
        activeExamData = null;
        alert(`Exam submitted successfully! You scored ${score} out of ${studentAnswers.length}.`);
        loadTests();
    };

    // --- Enhanced Community Chat Hub & Real-time Polling ---
    window.previewAttachmentName = function() {
        const fileInput = document.getElementById('chat-attachment');
        const label = document.getElementById('attachment-label');
        if (fileInput.files.length > 0) {
            label.textContent = `Attached: ${fileInput.files[0].name}`;
        } else {
            label.textContent = '';
        }
    };

    window.postMessage = function() {
        const msgInput = document.getElementById('chat-msg');
        const fileInput = document.getElementById('chat-attachment');
        const message = msgInput.value.trim();
        
        if (!message && fileInput.files.length === 0) return;

        const savePost = (attachmentData = null) => {
            const chats = JSON.parse(localStorage.getItem('edu_chats')) || [];
            chats.push({
                id: 'post_' + Date.now(),
                sender: currentUsername,
                role: currentUserRole,
                text: message,
                attachment: attachmentData,
                likes: 0,
                likedBy: [],
                replies: [],
                date: new Date().toLocaleString()
            });
            localStorage.setItem('edu_chats', JSON.stringify(chats));

            msgInput.value = '';
            fileInput.value = '';
            document.getElementById('attachment-label').textContent = '';
            loadChatFeed();
        };

        if (fileInput.files.length > 0) {
            const reader = new FileReader();
            reader.onload = function(e) {
                savePost(e.target.result);
            };
            reader.readAsDataURL(fileInput.files[0]);
        } else {
            savePost(null);
        }
    };

    window.likePost = function(postId) {
        const chats = JSON.parse(localStorage.getItem('edu_chats')) || [];
        const post = chats.find(c => c.id === postId);
        if (!post) return;

        if (!post.likedBy) post.likedBy = [];
        
        const userIndex = post.likedBy.indexOf(currentUsername);
        if (userIndex > -1) {
            post.likedBy.splice(userIndex, 1);
            post.likes = Math.max(0, post.likes - 1);
        } else {
            post.likedBy.push(currentUsername);
            post.likes++;
        }

        localStorage.setItem('edu_chats', JSON.stringify(chats));
        loadChatFeed();
    };

    window.postReply = function(postId) {
        const replyInput = document.getElementById(`reply-input-${postId}`);
        const replyText = replyInput ? replyInput.value.trim() : '';
        if (!replyText) return;

        const chats = JSON.parse(localStorage.getItem('edu_chats')) || [];
        const post = chats.find(c => c.id === postId);
        if (!post) return;

        if (!post.replies) post.replies = [];
        post.replies.push({
            sender: currentUsername,
            role: currentUserRole,
            text: replyText,
            date: new Date().toLocaleString()
        });

        localStorage.setItem('edu_chats', JSON.stringify(chats));
        loadChatFeed();
    };

    window.deleteChatPost = function(postId) {
        if (!confirm('Are you sure you want to delete this post?')) return;
        let chats = JSON.parse(localStorage.getItem('edu_chats')) || [];
        chats = chats.filter(c => c.id !== postId);
        localStorage.setItem('edu_chats', JSON.stringify(chats));
        loadChatFeed();
    };

    function formatChatText(text) {
        // Parse code blocks wrapped in ```
        if (text.includes('```')) {
            let parts = text.split('```');
            let formatted = '';
            for (let i = 0; i < parts.length; i++) {
                if (i % 2 === 1) {
                    formatted += `<div class="chat-code-block">${escapeHtml(parts[i].trim())}</div>`;
                } else {
                    formatted += escapeHtml(parts[i]);
                }
            }
            return formatted;
        }
        return escapeHtml(text);
    }

    function escapeHtml(string) {
        return String(string)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function loadChatFeed() {
        const chats = JSON.parse(localStorage.getItem('edu_chats')) || [];
        const feed = document.getElementById('chat-feed');
        if (!feed) return;
        feed.innerHTML = '';

        if (chats.length === 0) {
            feed.innerHTML = '<p style="color: var(--text-muted);">No messages in discussion feed yet. Be the first to start a discussion!</p>';
            return;
        }

        chats.slice().reverse().forEach(chat => {
            let badge = chat.role === 'teacher' ? '<span class="badge-teacher">Teacher</span>' : '<span class="badge-student">Student</span>';
            let attachmentHtml = chat.attachment ? `<div style="margin-top: 12px;"><img src="${chat.attachment}" style="max-width: 100%; max-height: 260px; border-radius: 12px; border: 1px solid var(--border);"></div>` : '';
            
            let isLiked = chat.likedBy && chat.likedBy.includes(currentUsername);
            let likeColor = isLiked ? 'color: var(--primary); font-weight: 700;' : 'color: var(--text-muted);';
            
            let deleteBtn = (currentUserRole === 'teacher' || chat.sender === currentUsername) 
                ? `<button class="delete-btn-sm" onclick="deleteChatPost('${chat.id}')"><i data-lucide="trash-2" class="inline-icon"></i> Delete</button>` 
                : '';

            let repliesHtml = '';
            if (chat.replies && chat.replies.length > 0) {
                chat.replies.forEach(rep => {
                    let repBadge = rep.role === 'teacher' ? '<span class="badge-teacher" style="font-size: 0.65rem;">Teacher</span>' : '<span class="badge-student" style="font-size: 0.65rem;">Student</span>';
                    repliesHtml += `
                        <div class="chat-reply-item">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                <strong style="font-size: 0.85rem; display: flex; align-items: center; gap: 6px;">${rep.sender} ${repBadge}</strong>
                                <span style="font-size: 0.7rem; color: var(--text-muted);">${rep.date}</span>
                            </div>
                            <p style="color: var(--text); line-height: 1.4; white-space: pre-wrap;">${escapeHtml(rep.text)}</p>
                        </div>
                    `;
                });
            }

            feed.innerHTML += `
                <div class="chat-post animate-fade">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                        <strong style="display: flex; align-items: center; gap: 8px; font-size: 1rem;">${chat.sender} ${badge}</strong>
                        <div style="display: flex; align-items: center; gap: 12px;">
                            <span style="font-size: 0.75rem; color: var(--text-muted);">${chat.date}</span>
                            ${deleteBtn}
                        </div>
                    </div>
                    <p style="white-space: pre-wrap; color: var(--text); line-height: 1.5; font-size: 0.95rem;">${formatChatText(chat.text)}</p>
                    ${attachmentHtml}
                    
                    <div style="display: flex; align-items: center; gap: 16px; margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--border);">
                        <button class="btn-sm" onclick="likePost('${chat.id}')" style="background: rgba(255,255,255,0.05); border: 1px solid var(--border); ${likeColor}; display: flex; align-items: center; gap: 6px;">
                            <i data-lucide="thumbs-up" class="inline-icon"></i> ${chat.likes || 0} Likes
                        </button>
                    </div>

                    <div class="chat-replies">
                        ${repliesHtml}
                        <div style="display: flex; gap: 8px; margin-top: 8px;">
                            <input type="text" id="reply-input-${chat.id}" placeholder="Write a reply..." style="flex: 1; padding: 8px 12px; background: rgba(15, 23, 42, 0.7); border: 1px solid var(--border); border-radius: 8px; color: var(--text); font-size: 0.85rem;" onkeypress="if(event.key==='Enter')postReply('${chat.id}')">
                            <button class="btn-sm" onclick="postReply('${chat.id}')" style="padding: 8px 14px;">Reply</button>
                        </div>
                    </div>
                </div>
            `;
        });
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function startChatPolling() {
        let lastCount = (JSON.parse(localStorage.getItem('edu_chats')) || []).length;
        if (chatPollingInterval) clearInterval(chatPollingInterval);
        
        chatPollingInterval = setInterval(() => {
            const chats = JSON.parse(localStorage.getItem('edu_chats')) || [];
            if (chats.length > lastCount) {
                let diff = chats.length - lastCount;
                lastCount = chats.length;
                if (!document.getElementById('community-tab').classList.contains('active')) {
                    updateChatBadge(diff);
                } else {
                    loadChatFeed();
                }
            }
        }, 3000);
    }

    function updateChatBadge(count) {
        const badge = document.getElementById('chat-badge-count');
        if (!badge) return;
        if (count > 0) {
            badge.style.display = 'inline-block';
            badge.textContent = count;
        } else {
            badge.style.display = 'none';
            badge.textContent = '0';
        }
    }

    // --- Student Management & Proctoring Dashboard ---
    window.createNewStudent = function() {
        const user = document.getElementById('new-student-user').value.trim();
        const pass = document.getElementById('new-student-pass').value.trim();
        if (!user || !pass) return alert('Please enter both username and password.');

        const students = JSON.parse(localStorage.getItem('edu_students')) || [];
        if (students.some(s => s.user.toLowerCase() === user.toLowerCase())) return alert('Username already exists.');

        students.push({ user, pass });
        localStorage.setItem('edu_students', JSON.stringify(students));

        document.getElementById('new-student-user').value = '';
        document.getElementById('new-student-pass').value = '';
        loadStudentManagement();
        alert(`Student "${user}" created successfully!`);
    };

    function loadStudentManagement() {
        const students = JSON.parse(localStorage.getItem('edu_students')) || [];
        const container = document.getElementById('accounts-container');
        container.innerHTML = '';

        if (students.length === 0) {
            container.innerHTML = '<p style="color: var(--text-muted);">No registered student accounts.</p>';
            return;
        }

        let html = `
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Username</th>
                        <th>Password</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
        `;

        students.forEach((st, index) => {
            html += `
                <tr>
                    <td><strong>${st.user}</strong></td>
                    <td><input type="text" id="pass-${index}" value="${st.pass}" style="padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border); background: rgba(15, 23, 42, 0.7); color: var(--text);"></td>
                    <td>
                        <button class="btn-sm" onclick="updateStudentPassword(${index})">Update</button>
                        <button class="delete-btn-sm" onclick="deleteStudentAccount('${st.user}')">Delete</button>
                    </td>
                </tr>
            `;
        });

        html += `</tbody></table>`;
        container.innerHTML = html;
    }

    window.updateStudentPassword = function(index) {
        const students = JSON.parse(localStorage.getItem('edu_students')) || [];
        const newPass = document.getElementById(`pass-${index}`).value.trim();
        if (!newPass) return alert('Password cannot be empty.');

        students[index].pass = newPass;
        localStorage.setItem('edu_students', JSON.stringify(students));
        alert('Password updated successfully!');
    };

    window.deleteStudentAccount = function(username) {
        if (!confirm(`Are you sure you want to delete student account "${username}"?`)) return;
        let students = JSON.parse(localStorage.getItem('edu_students')) || [];
        students = students.filter(s => s.user !== username);
        localStorage.setItem('edu_students', JSON.stringify(students));
        loadStudentManagement();
    };

    // --- Exam Results Filter & Export Integration ---
    window.loadStudentResults = function() {
        const results = JSON.parse(localStorage.getItem('edu_results')) || [];
        const tests = JSON.parse(localStorage.getItem('edu_tests')) || [];
        const container = document.getElementById('results-container');
        const filterSelect = document.getElementById('filter-exam-select');
        
        if (!filterSelect || !container) return;
        const currentFilter = filterSelect.value;
        
        filterSelect.innerHTML = '<option value="all">All Exams (Complete Directory)</option>';
        tests.forEach(test => {
            const selectedAttr = (currentFilter === test.title) ? 'selected' : '';
            filterSelect.innerHTML += `<option value="${test.title}" ${selectedAttr}>${test.title}</option>`;
        });

        let filteredResults = results;
        if (filterSelect.value !== 'all') {
            filteredResults = results.filter(r => r.testTitle === filterSelect.value);
        }

        if (filteredResults.length === 0) {
            container.innerHTML = '<p style="color: var(--text-muted);">No exam submissions found for this selection.</p>';
            return;
        }

        let tableHtml = `
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Student</th>
                        <th>Exam Model</th>
                        <th>Score</th>
                        <th>Anti-Cheat Status</th>
                        <th>Date</th>
                        <th>Audit</th>
                    </tr>
                </thead>
                <tbody>
        `;

        filteredResults.forEach((res) => {
            let violationBadge = (res.violations > 0) 
                ? `<span style="background: rgba(244, 63, 94, 0.15); color: #f87171; border: 1px solid rgba(244, 63, 94, 0.3); padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 0.75rem;">Flagged (${res.violations} violations)</span>`
                : `<span style="background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 0.75rem;">Clean</span>`;

            tableHtml += `
                <tr>
                    <td style="font-weight: 600;">${res.student}</td>
                    <td>${res.testTitle}</td>
                    <td style="color: #34d399; font-weight: 600;">${res.score} / ${res.total}</td>
                    <td>${violationBadge}</td>
                    <td style="color: var(--text-muted); font-size: 0.875rem;">${res.date}</td>
                    <td><button class="btn-sm" onclick="viewAnswers('${res.id}')">Review & Grade</button></td>
                </tr>
            `;
        });

        tableHtml += `</tbody></table>`;
        container.innerHTML = tableHtml;
        if (typeof lucide !== 'undefined') lucide.createIcons();
    };

    window.exportResultsToExcel = function() {
        const results = JSON.parse(localStorage.getItem('edu_results')) || [];
        const filterSelect = document.getElementById('filter-exam-select');
        const selectedExam = filterSelect ? filterSelect.value : 'all';

        let exportData = results;
        if (selectedExam !== 'all') exportData = results.filter(r => r.testTitle === selectedExam);

        if (exportData.length === 0) return alert('No data available to export.');

        let csvContent = "data:text/csv;charset=utf-8,";
        csvContent += "Student,Exam Title,Score,Total Questions,Tab Switch Violations,Submission Date\r\n";

        exportData.forEach(row => {
            const student = `"${row.student}"`;
            const title = `"${row.testTitle.replace(/"/g, '""')}"`;
            const score = row.score;
            const total = row.total;
            const violations = row.violations;
            const date = `"${row.date}"`;
            csvContent += [student, title, score, total, violations, date].join(",") + "\r\n";
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", selectedExam === 'all' ? 'All_Exam_Results.csv' : `${selectedExam.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_results.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    function loadMyResults() {
        const results = JSON.parse(localStorage.getItem('edu_results')) || [];
        const myResults = results.filter(r => r.student === currentUsername);
        const container = document.getElementById('my-results-container');
        container.innerHTML = '';

        if (myResults.length === 0) {
            container.innerHTML = '<p style="color: var(--text-muted);">You have not completed any exams yet.</p>';
            return;
        }

        let tableHtml = `
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Exam Model</th>
                        <th>Score</th>
                        <th>Proctoring Log</th>
                        <th>Date</th>
                        <th>Review</th>
                    </tr>
                </thead>
                <tbody>
        `;

        myResults.forEach((res) => {
            let violationText = res.violations > 0 ? `${res.violations} violation(s) logged` : 'Clean session';
            tableHtml += `
                <tr>
                    <td style="font-weight: 600;">${res.testTitle}</td>
                    <td style="color: #34d399; font-weight: 600;">${res.score} / ${res.total}</td>
                    <td style="color: var(--text-muted); font-size: 0.875rem;">${violationText}</td>
                    <td style="color: var(--text-muted); font-size: 0.875rem;">${res.date}</td>
                    <td><button class="btn-sm" onclick="viewAnswers('${res.id}')">View Details</button></td>
                </tr>
            `;
        });

        tableHtml += `</tbody></table>`;
        container.innerHTML = tableHtml;
    }

    window.viewAnswers = function(resultId) {
        const results = JSON.parse(localStorage.getItem('edu_results')) || [];
        const res = results.find(r => r.id === resultId);
        if (!res || !res.answers) return;

        const modalBody = document.getElementById('modal-answers-body');
        let violationNotice = res.violations > 0 ? `<p style="color: #f87171; font-size: 0.85rem; font-weight: 600; margin-bottom: 12px;">⚠️ Proctoring Alert: Student triggered ${res.violations} anti-cheat violation(s).</p>` : '';
        
        modalBody.innerHTML = `<h4 style="margin-bottom: 8px; color: var(--primary); font-size: 1.1rem;">${res.testTitle} — Student: ${res.student}</h4>${violationNotice}`;

        res.answers.forEach((ans, idx) => {
            let isCorrect = (ans.studentAnswer.toLowerCase() === ans.correctAnswer.toLowerCase()) || ans.forcedCorrect;
            let colorStyle = isCorrect ? 'color: #34d399;' : 'color: #f87171;';
            let overrideBtn = (currentUserRole === 'teacher' && !isCorrect && ans.type !== 'choice') 
                ? `<button class="btn-sm" style="margin-top: 8px; background: linear-gradient(135deg, #059669, #10b981);" onclick="markAsCorrect('${res.id}', ${idx})">Override & Grade as Correct</button>` 
                : '';

            modalBody.innerHTML += `
                <div style="background: rgba(15, 23, 42, 0.5); padding: 16px; border-radius: 12px; margin-bottom: 12px; border: 1px solid var(--border);">
                    <p style="font-weight: 600; font-size: 0.95rem;">Q${idx + 1}: ${ans.question}</p>
                    <p style="font-size: 0.875rem; margin-top: 6px;">Student Answer: <span style="${colorStyle} font-weight: 600;">${ans.studentAnswer || '(No Answer)'}</span></p>
                    <p style="font-size: 0.875rem; color: var(--text-muted); margin-top: 4px;">Correct Answer: ${ans.correctAnswer}</p>
                    ${overrideBtn}
                </div>
            `;
        });

        document.getElementById('answer-modal').style.display = 'flex';
    };

    window.markAsCorrect = function(resultId, answerIndex) {
        let results = JSON.parse(localStorage.getItem('edu_results')) || [];
        let res = results.find(r => r.id === resultId);
        if (!res) return;

        res.answers[answerIndex].forcedCorrect = true;
        let newScore = 0;
        res.answers.forEach(ans => {
            if ((ans.studentAnswer.toLowerCase() === ans.correctAnswer.toLowerCase()) || ans.forcedCorrect) newScore++;
        });
        res.score = newScore;

        localStorage.setItem('edu_results', JSON.stringify(results));
        window.viewAnswers(resultId);
        if (currentUserRole === 'teacher') loadStudentResults();
    };

    window.closeModal = function() {
        document.getElementById('answer-modal').style.display = 'none';
    };
});