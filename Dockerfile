FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
COPY src src
RUN mvn -q package
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/target/roster-1.0.jar app.jar
ENV SERVER_ADDRESS=0.0.0.0
USER 10001
EXPOSE 8787
ENTRYPOINT ["java","-jar","app.jar"]
