# greet: print a greeting for the name given as the first argument.
name = ARGV[0]
if name.nil? || name.empty?
  warn "greet: a name is required"
  exit 1
end
puts "Hello, #{name}!"
