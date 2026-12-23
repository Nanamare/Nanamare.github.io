# frozen_string_literal: true

# Automatically populates clean per-post SEO description and fallback og:image
# when not explicitly specified in front matter.

Jekyll::Hooks.register :site, :post_read do |site|
  site.posts.docs.each do |post|
    raw = post.content.to_s

    if post.data['description'].nil? || post.data['description'].to_s.strip.empty?
      cleaned = raw.dup
      # Remove fenced code blocks
      cleaned.gsub!(/```[\s\S]*?```/, ' ')
      cleaned.gsub!(/~~~[\s\S]*?~~~/, ' ')
      # Remove migrated Tistory source citation lines
      cleaned.gsub!(/^\s*>\s*원문\s*:.*$/u, ' ')
      # Remove Markdown images and HTML tags
      cleaned.gsub!(/!\[[^\]]*\]\([^)]+\)/, ' ')
      cleaned.gsub!(/<[^>]+>/, ' ')
      # Convert Markdown links [text](url) -> text
      cleaned.gsub!(/\[([^\]]+)\]\([^)]+\)/, '\1')
      # Strip Markdown formatting characters (preserve single ~ in ranges like 5~6)
      cleaned.gsub!(/^[\s#>*+-]+/, '')
      cleaned.gsub!(/~~/, '')
      cleaned.gsub!(/[*_`]/, '')
      cleaned.gsub!(/&nbsp;/i, ' ')
      cleaned.gsub!(/\s+/, ' ')
      cleaned.strip!

      unless cleaned.empty?
        max_len = 155
        if cleaned.length > max_len
          snippet = cleaned[0, max_len]
          last_space = snippet.rindex(' ')
          snippet = snippet[0, last_space] if last_space && last_space > 80
          cleaned = "#{snippet.strip}..."
        end
        post.data['description'] = cleaned
      end
    end

    if post.data['image'].nil? && (post.data['seo_image'].nil? || post.data['seo_image'].to_s.strip.empty?)
      match = raw.match(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/) ||
              raw.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i)
      if match && !match[1].to_s.strip.empty?
        post.data['seo_image'] = match[1].strip
      end
    end
  end
end
